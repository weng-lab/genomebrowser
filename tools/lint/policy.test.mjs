import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findBrokenLinks } from "./doc-links.mjs";
import { allowedFeatureDeps } from "./oxlint-plugin.mjs";
import { findCaseCollisions } from "./path-case.mjs";
import { findUnknownHosts } from "./url-hosts.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const oxlint = join(root, "node_modules/.bin/oxlint");
const config = readFileSync(join(root, ".oxlintrc.json"), "utf8");

function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

function stripComments(source) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < source.length) {
        const c = source[i];
        out += c;
        i += 1;
        if (c === "\\" && i < source.length) {
          out += source[i];
          i += 1;
        } else if (c === quote) {
          break;
        }
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < source.length && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1;
      i += 2;
      out += " ";
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Extract module specifiers from a TS/JS source file.
 * When `runtimeOnly` is true, ignores `import type`, `export type`, and brace imports
 * whose specifiers are all marked `type`.
 */
function extractImports(source, { runtimeOnly = false } = {}) {
  const clean = stripComments(source);
  const specifiers = [];

  // Static import / re-export statements
  const staticRe =
    /(?:^|[;\n])\s*(import|export)\s+(?:(type)\s+)?(?:(\*[^;]*?from|\{[^}]*\}[^;]*?from|[^;'"`]*?\sfrom)\s+)?['"]([^'"]+)['"]/g;
  for (const match of clean.matchAll(staticRe)) {
    const isTypeKeyword = Boolean(match[2]);
    const clause = match[3] ?? "";
    const spec = match[4];
    if (runtimeOnly && isTypeKeyword) continue;
    if (runtimeOnly && clause.startsWith("{")) {
      const inside = clause.slice(1, clause.indexOf("}"));
      const items = inside
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      if (items.length > 0 && items.every((item) => /^type\s+/.test(item))) continue;
    }
    specifiers.push(spec);
  }

  // Dynamic import("...")
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of clean.matchAll(dynamicRe)) {
    specifiers.push(match[1]);
  }

  return specifiers;
}

function walkSourceFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (/\.(?:[cm]?[jt]sx?)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function resolveOnDisk(repoRoot, fromRel, spec) {
  const base = posix.normalize(posix.join(posix.dirname(fromRel), spec));
  const candidates = [base];
  if (/\.[cm]?js$/i.test(base)) {
    const stem = base.replace(/\.[cm]?js$/i, "");
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`, `${stem}.jsx`);
  }
  candidates.push(
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.cts`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.cjs`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.mjs`,
  );
  for (const candidate of candidates) {
    const full = join(repoRoot, candidate);
    if (existsSync(full) && statSync(full).isFile()) return candidate;
  }
  return null;
}

function findFeatureDepCycle(deps) {
  const visiting = new Set();
  const visited = new Set();
  const stack = [];

  function dfs(node) {
    visiting.add(node);
    stack.push(node);
    for (const next of deps[node] ?? []) {
      if (visiting.has(next)) {
        return [...stack.slice(stack.indexOf(next)), next];
      }
      if (!visited.has(next)) {
        const cycle = dfs(next);
        if (cycle) return cycle;
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  }

  for (const node of Object.keys(deps)) {
    if (!visited.has(node)) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

function matchesPackage(spec, pkg) {
  return spec === pkg || spec.startsWith(`${pkg}/`);
}

function isTsxPath(filePath) {
  return /\.[cm]?[jt]sx$/i.test(filePath);
}

function listEntryFiles(repoRoot, entryRelDirs) {
  const entries = [];
  for (const dir of entryRelDirs) {
    for (const abs of walkSourceFiles(join(repoRoot, dir))) {
      const rel = toPosix(abs.slice(repoRoot.length).replace(/^[/\\]/, ""));
      if (!/\.(?:test|spec)\.[^/]+$/.test(rel)) entries.push(rel);
    }
  }
  return entries.sort();
}

function findTransitiveForbiddenImports(
  repoRoot,
  entryRelDirs,
  { isForbiddenPackage, isForbiddenFile },
) {
  const entries = listEntryFiles(repoRoot, entryRelDirs);
  const violations = [];

  for (const entry of entries) {
    if (isForbiddenFile?.(entry)) {
      violations.push([entry]);
      continue;
    }
    const seen = new Set([entry]);
    const queue = [[entry]];
    while (queue.length > 0) {
      const chain = queue.shift();
      const current = chain[chain.length - 1];
      const source = readFileSync(join(repoRoot, current), "utf8");
      const imports = extractImports(source, { runtimeOnly: true });
      for (const spec of imports) {
        if (!spec.startsWith(".")) {
          if (isForbiddenPackage(spec)) violations.push([...chain, spec]);
          continue;
        }
        const next = resolveOnDisk(repoRoot, current, spec);
        if (!next) {
          if (isForbiddenFile?.(spec)) violations.push([...chain, spec]);
          continue;
        }
        if (isForbiddenFile?.(next)) {
          violations.push([...chain, next]);
          continue;
        }
        if (!seen.has(next)) {
          seen.add(next);
          queue.push([...chain, next]);
        }
      }
    }
  }
  return violations;
}

const isEveForbiddenPackage = (spec) =>
  matchesPackage(spec, "server-only") ||
  matchesPackage(spec, "drizzle-orm") ||
  matchesPackage(spec, "pg") ||
  matchesPackage(spec, "react") ||
  matchesPackage(spec, "react-dom") ||
  spec.startsWith("@mui/");

const isCommandForbiddenPackage = (spec) =>
  matchesPackage(spec, "react") ||
  matchesPackage(spec, "react-dom") ||
  spec.startsWith("@mui/") ||
  spec === "@weng-lab/genomebrowser" ||
  matchesPackage(spec, "@weng-lab/genomebrowser-tracks") ||
  matchesPackage(spec, "@weng-lab/genomebrowser-ui") ||
  matchesPackage(spec, "@weng-lab/genomic-reader") ||
  matchesPackage(spec, "server-only");

function findFeatureCommandDirs(repoRoot) {
  const featuresDir = join(repoRoot, "apps/web/features");
  if (!existsSync(featuresDir)) return [];
  const dirs = [];
  for (const entry of readdirSync(featuresDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const cmdRel = `apps/web/features/${entry.name}/commands`;
    if (existsSync(join(repoRoot, cmdRel))) dirs.push(cmdRel);
  }
  return dirs.sort();
}

// Exercise the actual CLI/config seam, including package-local config discovery.
// Generated fixtures stay outside the workspace so forbidden examples cannot leak into lint/build.
test("lint policy rejects forbidden imports and accepts supported dependencies", () => {
  const fixture = mkdtempSync(join(tmpdir(), "genomebrowser-lint-"));
  const write = (path, source) => {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), source);
  };
  try {
    write(".oxlintrc.json", config);
    write(
      "tools/lint/oxlint-plugin.mjs",
      readFileSync(join(root, "tools/lint/oxlint-plugin.mjs"), "utf8"),
    );
    mkdirSync(join(fixture, "node_modules"));
    symlinkSync(
      join(root, "node_modules/oxlint-tsgolint"),
      join(fixture, "node_modules/oxlint-tsgolint"),
      "dir",
    );
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { noEmit: true, jsx: "react-jsx", lib: ["esnext"] },
        include: ["**/*.ts", "**/*.tsx"],
      }),
    );

    const cases = [
      // shared/ isolation
      ["apps/web/shared/probe.ts", "../features/browser/view", false],
      ["apps/web/shared/probe.ts", "../platform/commands", false],
      ["apps/web/shared/probe.ts", "../server", false],
      ["apps/web/shared/probe.ts", "../app/page", false],
      ["apps/web/shared/probe.ts", "../agent/agent", false],
      ["apps/web/shared/probe.ts", "server-only", false],
      ["apps/web/shared/probe.ts", "./server/respond", false],
      ["apps/web/shared/probe.ts", "drizzle-orm", false],
      ["apps/web/shared/probe.ts", "pg", false],
      ["apps/web/shared/probe.ts", "redis", false],
      ["apps/web/shared/probe.ts", "./workspace/types", true],
      ["apps/web/shared/workspace/probe.ts", "@weng-lab/genomebrowser", false],
      ["apps/web/shared/workspace/probe.ts", "../ui/theme", true],
      ["apps/web/shared/workspace/probe.ts", "@mui/material/CssBaseline", true],
      ["apps/web/shared/ui/probe.ts", "@weng-lab/genomebrowser-ui", false],
      ["apps/web/shared/ui/probe.ts", "../workspace/types", false],
      ["apps/web/shared/ui/probe.ts", "../../features/sessions/SessionProvider", false],
      ["apps/web/shared/ui/probe.ts", "@mui/material/Box", true],

      // platform/ isolation
      ["apps/web/platform/probe.ts", "../features/browser/region", false],
      ["apps/web/platform/probe.ts", "../shared/ui/color", false],
      ["apps/web/platform/probe.ts", "../app/page", false],
      ["apps/web/platform/probe.ts", "../server", false],
      ["apps/web/platform/probe.ts", "../agent/agent", false],
      ["apps/web/platform/probe.ts", "./server/database", false],
      ["apps/web/platform/probe.ts", "server-only", false],
      ["apps/web/platform/probe.ts", "pg", false],
      ["apps/web/platform/probe.ts", "redis", false],
      ["apps/web/platform/probe.ts", "zod", true],
      ["apps/web/platform/server/probe.ts", "../../features/sessions/schema", false],
      ["apps/web/platform/server/probe.ts", "../../server", false],
      ["apps/web/platform/server/probe.ts", "../../shared/ui/color", false],
      ["apps/web/platform/server/probe.ts", "../../app/page", false],
      ["apps/web/platform/server/probe.ts", "../../agent/agent", false],
      ["apps/web/platform/server/probe.ts", "pg", true],
      ["apps/web/platform/server/probe.ts", "drizzle-orm", true],
      ["apps/web/platform/server/probe.ts", "redis", true],

      // cross-feature imports (allowlist + default-deny)
      ["apps/web/features/sessions/probe.ts", "../browser/region", true],
      ["apps/web/features/sessions/probe.ts", "../account/settings", true],
      ["apps/web/features/sessions/probe.ts", "../mcp/server/mcp", false],
      ["apps/web/features/sessions/probe.ts", "../agent/useAgentSession", false],
      ["apps/web/features/mcp/probe.ts", "../sessions/schema", true],
      ["apps/web/features/mcp/probe.ts", "../account/settings", true],
      ["apps/web/features/mcp/probe.ts", "../browser/region", false],
      ["apps/web/features/mcp/probe.ts", "../agent/server/threads", false],
      ["apps/web/features/agent/probe.ts", "../mcp/remoteControl", true],
      ["apps/web/features/agent/probe.ts", "../mcp/server/mcp", false],
      ["apps/web/features/agent/server/probe.ts", "../../mcp/server/mcp", true],
      ["apps/web/features/agent/probe.ts", "../sessions/schema", true],
      ["apps/web/features/agent/probe.ts", "../account/settings", true],
      ["apps/web/features/agent/probe.ts", "../browser/region", false],
      ["apps/web/features/browser/probe.ts", "../sessions/schema", false],
      ["apps/web/features/browser/probe.ts", "../sessions", false],
      ["apps/web/features/browser/probe.ts", "../agent/useAgentSession", false],
      ["apps/web/features/browser/probe.ts", "../account/settings", false],
      ["apps/web/features/account/probe.ts", "../sessions/SessionProvider", false],
      ["apps/web/features/collections/probe.ts", "../browser/region", false],
      ["apps/web/features/brandnew/probe.ts", "../sessions/schema", false],
      ["apps/web/features/sessions/probe.ts", "../brandnew/helper", false],

      // feature layer upward/platform/shared/server boundaries
      ["apps/web/features/browser/probe.ts", "../../server", false],
      ["apps/web/features/browser/probe.ts", "../../app/page", false],
      ["apps/web/features/browser/probe.ts", "../../agent/agent", false],
      ["apps/web/features/browser/probe.ts", "../../platform/commands", true],
      ["apps/web/features/browser/probe.ts", "../../platform/server/database", false],
      ["apps/web/features/browser/probe.ts", "../../shared/workspace/types", true],
      ["apps/web/features/account/components/probe.ts", "../server/identity", false],
      ["apps/web/features/sessions/probe.ts", "./server/sessions", false],
      ["apps/web/features/sessions/server/probe.ts", "../../../server", false],
      ["apps/web/features/sessions/server/probe.ts", "../../../agent/agent", false],
      ["apps/web/features/sessions/server/probe.ts", "../../../platform/server/database", true],
      ["apps/web/proxy.ts", "./features/account/server/identity", true],

      // app route layer boundaries
      ["apps/web/app/(workspace)/probe.ts", "../../features/browser/view", true],
      ["apps/web/app/(workspace)/probe.ts", "../../server", false],
      ["apps/web/app/(workspace)/probe.ts", "../../agent/agent", false],
      ["apps/web/app/(workspace)/probe.ts", "../../features/sessions/server/sessions", false],
      ["apps/web/app/probe.ts", "../server", false],
      ["apps/web/app/probe.ts", "../agent/agent", false],
      ["apps/web/app/probe.ts", "../features/sessions/server/sessions", false],
      ["apps/web/app/api/probe.ts", "../../server", true],
      ["apps/web/app/api/probe.ts", "../../features/sessions/server/http", true],
      ["apps/web/app/api/probe.ts", "../../platform/server/database", false],
      ["apps/web/app/api/probe.ts", "../../platform/server/redis", false],
      ["apps/web/app/api/probe.ts", "../../shared/ui/color", false],
      ["apps/web/app/api/probe.ts", "../../agent/agent", false],

      // features/*/commands/** isomorphism
      ["apps/web/features/browser/commands/probe.ts", "react", false],
      ["apps/web/features/browser/commands/probe.ts", "react-dom", false],
      ["apps/web/features/browser/commands/probe.ts", "@mui/material/Box", false],
      ["apps/web/features/browser/commands/probe.ts", "@mui/icons-material/Add", false],
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomebrowser", false],
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomebrowser-tracks", false],
      [
        "apps/web/features/browser/commands/probe.ts",
        "@weng-lab/genomebrowser-tracks/shared",
        false,
      ],
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomebrowser/track-order", true],
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomebrowser-ui", false],
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomic-reader", false],
      ["apps/web/features/browser/commands/probe.ts", "../BrowserSvg.tsx", false],
      ["apps/web/features/browser/commands/probe.ts", "../components/BrowserView", false],
      ["apps/web/features/browser/commands/probe.ts", "../server/screenGraphql", false],
      ["apps/web/features/browser/commands/probe.ts", "server-only", false],
      ["apps/web/features/browser/commands/probe.ts", "../../../server", false],
      ["apps/web/features/browser/commands/probe.ts", "zod", true],
      ["apps/web/features/browser/commands/probe.ts", "../../../platform/commands", true],
      ["apps/web/features/browser/commands/probe.ts", "../region", true],
      ["apps/web/features/browser/commands/probe.ts", "./other", true],

      // DB and Redis placement
      ["apps/web/app/api/probe.ts", "redis", false],
      ["apps/web/app/api/probe.ts", "pg", false],
      ["apps/web/app/api/probe.ts", "drizzle-orm", false],
      ["apps/web/app/(workspace)/probe.ts", "redis", false],
      ["apps/web/app/(workspace)/probe.ts", "pg", false],
      ["apps/web/app/(workspace)/probe.ts", "../../platform/server/database", false],
      ["apps/web/server.ts", "redis", true],
      ["apps/web/server.ts", "pg", true],
      ["apps/web/server.ts", "drizzle-orm", true],
      ["apps/web/server.ts", "./platform/server/database", true],
      ["apps/web/server.ts", "./features/sessions/server/sessions", true],
      ["apps/web/features/agent/probe.ts", "redis", false],
      ["apps/web/features/agent/server/probe.ts", "redis", true],
      ["apps/web/features/browser/probe.ts", "drizzle-orm", false],
      ["apps/web/features/sessions/server/probe.ts", "drizzle-orm", true],
      ["apps/web/scripts/probe.ts", "drizzle-orm", false],
      ["apps/web/scripts/probe.ts", "pg", false],
      ["apps/web/scripts/probe.ts", "redis", false],
      ["apps/web/scripts/probe.ts", "../platform/server/database", false],
      ["apps/web/scripts/probe.ts", "../features/sessions/server/table", false],
      ["apps/web/agent/probe.ts", "drizzle-orm", false],
      ["apps/web/agent/probe.ts", "pg", false],
      ["apps/web/agent/probe.ts", "redis", false],
      ["apps/web/agent/probe.ts", "react", false],
      ["apps/web/agent/probe.ts", "react-dom", false],
      ["apps/web/agent/probe.ts", "@mui/material/Box", false],
      ["apps/web/agent/probe.ts", "server-only", false],
      ["apps/web/agent/probe.ts", "../server", false],
      ["apps/web/agent/probe.ts", "../app/api/mcp/route", false],
      ["apps/web/agent/probe.ts", "../features/browser/components/BrowserView", false],
      ["apps/web/agent/probe.ts", "../features/sessions/server/table", false],
      ["apps/web/agent/probe.ts", "../features/browser/BrowserSvg.tsx", false],
      ["apps/web/agent/probe.ts", "../features/mcp/server/credential", true],
      ["apps/web/agent/probe.ts", "../features/agent/server/bindProof", true],
      ["apps/web/agent/probe.ts", "../platform/server/deployment", true],

      // package boundaries
      ["packages/core/src/probe.ts", "@weng-lab/genomebrowser-tracks", false],
      ["packages/reader/src/probe.ts", "react", false],
      ["packages/tracks/src/probe.ts", "../../ui/src/index", false],
      ["packages/tracks/src/probe.ts", "@weng-lab/genomebrowser", true],
      ["packages/ui/src/probe.ts", "@weng-lab/genomebrowser-tracks", true],
      ["packages/ui/src/probe.ts", "@mui/material/CssBaseline", false],
      ["packages/core/src/probe.ts", "@mui/material/GlobalStyles", false],
      ["packages/tracks/src/probe.ts", "@mui/material/Box", true],
      ["packages/tracks/test/probe.ts", "../../core/src/browser/state/browserContextState", false],
      ["packages/tracks/test/core/probe.ts", "../../../core/test/browser/idleDataSource", false],
      ["packages/ui/test/probe.ts", "@weng-lab/genomebrowser/src/lib", false],
      ["apps/web/test/probe.ts", "../../../packages/core/src/lib", false],
      ["packages/tracks/test/core/probe.ts", "../../src/bam/tooltip", true],
      ["packages/tracks/test/probe.ts", "@weng-lab/genomebrowser", true],
    ];

    // Group cases by file path so every case gets a deterministic line number in a single oxlint run per cwd.
    const byFile = new Map();
    const packageDirs = new Set();
    for (const [path, imported, allowed] of cases) {
      const list = byFile.get(path) ?? [];
      list.push({ line: list.length + 1, imported, allowed });
      byFile.set(path, list);
      packageDirs.add(path.split("/").slice(0, 2).join("/"));
    }

    for (const [path, entries] of byFile) {
      const source = entries
        .map(
          ({ imported }, index) =>
            `export { value as v${index} } from ${JSON.stringify(imported)};`,
        )
        .join("\n");
      write(path, `${source}\n`);
    }

    // Also test on-disk .tsx resolution (extensionless and .js-substituted), disallowing .tsx files
    // directly under features/*/commands/, agent .tsx imports, and import type vs runtime in commands/
    write("apps/web/features/browser/Widget.tsx", "export const Widget = () => null;\n");
    write(
      "apps/web/features/browser/commands/importTsx.ts",
      'export { Widget } from "../Widget";\n',
    );
    write(
      "apps/web/features/browser/commands/importJsToTsx.ts",
      'export { Widget } from "../Widget.js";\n',
    );
    write("apps/web/features/browser/commands/badCommand.tsx", "export const bad = 1;\n");
    write(
      "apps/web/features/browser/commands/typeOnlyImports.ts",
      [
        'import type { BrowserImage } from "@weng-lab/genomebrowser";',
        'import { type TrackSet } from "@weng-lab/genomebrowser";',
        'export type { BedSchemaKey } from "@weng-lab/genomebrowser-tracks/shared";',
        'export { type TrackConfig } from "@weng-lab/genomebrowser-tracks";',
        "export type Probe = [BrowserImage, TrackSet];",
      ].join("\n") + "\n",
    );
    write("apps/web/agent/importTsx.ts", 'export { Widget } from "../features/browser/Widget";\n');

    const runOxlint = (cwd) => {
      const result = spawnSync(oxlint, [".", "--format", "json"], { cwd, encoding: "utf8" });
      assert.ok(result.stdout.startsWith("{"), result.stdout + result.stderr);
      return JSON.parse(result.stdout);
    };

    const isBoundaryDiagnostic = (diagnostic) =>
      diagnostic.code === "eslint(no-restricted-imports)" ||
      diagnostic.code === "genomebrowser(import-boundaries)";

    const checkRun = (cwd, prefix) => {
      const report = runOxlint(cwd);
      const diagnosticsByKey = new Map();
      for (const diagnostic of report.diagnostics) {
        if (!isBoundaryDiagnostic(diagnostic)) continue;
        const relFile = prefix
          ? `${prefix}/${toPosix(diagnostic.filename)}`
          : toPosix(diagnostic.filename);
        const line = diagnostic.labels?.[0]?.span?.line ?? 1;
        const key = `${relFile}:${line}`;
        diagnosticsByKey.set(key, diagnostic);
      }

      for (const [path, entries] of byFile) {
        if (prefix && !path.startsWith(`${prefix}/`)) continue;
        for (const { line, imported, allowed } of entries) {
          const hit = diagnosticsByKey.get(`${path}:${line}`);
          assert.equal(
            Boolean(hit),
            !allowed,
            `${path}:${line} -> ${imported} (cwd ${cwd}): ${hit ? hit.message : "unexpectedly allowed"}`,
          );
          if (!allowed && path.startsWith("apps/web/") && !path.startsWith("apps/web/test/")) {
            assert.equal(hit.code, "genomebrowser(import-boundaries)");
          }
        }
      }

      if (!prefix || prefix === "apps/web") {
        assert.equal(
          diagnosticsByKey.get("apps/web/features/browser/commands/importTsx.ts:1")?.code,
          "genomebrowser(import-boundaries)",
          `extensionless .tsx import from commands/ should fail (cwd ${cwd})`,
        );
        assert.equal(
          diagnosticsByKey.get("apps/web/features/browser/commands/importJsToTsx.ts:1")?.code,
          "genomebrowser(import-boundaries)",
          `.js-specifier import resolving to .tsx from commands/ should fail (cwd ${cwd})`,
        );
        assert.equal(
          diagnosticsByKey.get("apps/web/features/browser/commands/badCommand.tsx:1")?.code,
          "genomebrowser(import-boundaries)",
          `.tsx file under features/*/commands/ should fail (cwd ${cwd})`,
        );
        for (const line of [1, 2, 3, 4]) {
          assert.equal(
            diagnosticsByKey.get(`apps/web/features/browser/commands/typeOnlyImports.ts:${line}`),
            undefined,
            `type-only import/export at line ${line} in commands/ should be allowed (cwd ${cwd})`,
          );
        }
        assert.equal(
          diagnosticsByKey.get("apps/web/agent/importTsx.ts:1")?.code,
          "genomebrowser(import-boundaries)",
          `extensionless .tsx import from agent/ should fail (cwd ${cwd})`,
        );
      }
    };

    checkRun(fixture, "");
    for (const packageDir of packageDirs) {
      checkRun(join(fixture, packageDir), packageDir);
    }

    for (const path of [
      ...byFile.keys(),
      "apps/web/features/browser/Widget.tsx",
      "apps/web/features/browser/commands/importTsx.ts",
      "apps/web/features/browser/commands/importJsToTsx.ts",
      "apps/web/features/browser/commands/badCommand.tsx",
      "apps/web/features/browser/commands/typeOnlyImports.ts",
      "apps/web/agent/importTsx.ts",
    ]) {
      rmSync(join(fixture, path));
    }

    write(
      "apps/web/features/probe.ts",
      "export const value = 1; // oxlint-disable-line no-debugger\n",
    );
    let result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused oxlint-disable directive/);
    rmSync(join(fixture, "apps/web/features/probe.ts"));

    write(
      "apps/web/features/probe.ts",
      "export const value = 1; // eslint-disable-line no-debugger\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused eslint-disable directive/);
    rmSync(join(fixture, "apps/web/features/probe.ts"));

    write(
      "apps/web/features/violations.ts",
      `
import { useEffect } from "react";
const unused = 1;
export function useProbe(value: number) { useEffect(() => { console.log(value); }, []); }
Promise.reject(new Error("bare"));
void Promise.reject(new Error("void"));
declare function listen(callback: () => void): void;
listen(async () => {});
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const diagnostics = JSON.parse(result.stdout).diagnostics;
    for (const code of [
      "eslint(no-unused-vars)",
      "react-hooks(exhaustive-deps)",
      "typescript(no-floating-promises)",
      "typescript(no-misused-promises)",
    ]) {
      assert.ok(
        diagnostics.some(
          (diagnostic) => diagnostic.code === code && diagnostic.severity === "error",
        ),
        `${code}: ${result.stdout}`,
      );
    }
    assert.equal(
      diagnostics.filter((diagnostic) => diagnostic.code === "typescript(no-floating-promises)")
        .length,
      2,
    );
    rmSync(join(fixture, "apps/web/features/violations.ts"));

    write(
      "apps/web/features/handled.ts",
      'Promise.reject(new Error("handled")).catch(() => {});\n',
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    assert.equal(
      JSON.parse(result.stdout).diagnostics.filter((diagnostic) => diagnostic.severity === "error")
        .length,
      0,
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/features/handled.ts"));

    write(
      "packages/ui/test/probe.test.ts",
      `
declare const vi: { mock(path: string): void };
declare function trackStore(selector: (state: number) => number): number;
declare function useTrackStore(selector: (state: number) => number): number;
declare function createStore(init: () => number): number;
vi.mock("../src/internal");
vi.mock("@weng-lab/genomic-reader");
export const values = [trackStore((s) => s), useTrackStore((s) => s), createStore(() => 1)];
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/ui"),
      encoding: "utf8",
    });
    assert.deepEqual(
      JSON.parse(result.stdout)
        .diagnostics.filter((diagnostic) => diagnostic.code.startsWith("genomebrowser("))
        .map((diagnostic) => diagnostic.code)
        .sort(),
      ["genomebrowser(no-own-source-mock)", "genomebrowser(store-hook-name)"],
      result.stdout,
    );
    rmSync(join(fixture, "packages/ui/test/probe.test.ts"));

    write(
      "packages/core/src/constantCondition.ts",
      `
export function bad() {
  if (false) return 1;
  return 0;
}
export function kept(flag: boolean) {
  if (flag) return 1;
  return 0;
}
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: fixture,
      encoding: "utf8",
    });
    const constantCondition = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "eslint(no-constant-condition)" && diagnostic.severity === "error",
    );
    assert.deepEqual(
      constantCondition.map((diagnostic) => diagnostic.labels?.[0]?.span?.line),
      [3],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/src/constantCondition.ts"));

    write(
      "packages/core/src/dynamicIn.ts",
      `
const remove = ["toString"];
const set = { assay: "chip" };
export const both = remove.filter((field) => field in set);
export const missing = (field: string, metadata?: object) => field in (metadata ?? {});
export const narrow = (item: object) => "kind" in item;
export const quoted = (item: object) => \`kind\` in item;
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: fixture,
      encoding: "utf8",
    });
    const dynamicIn = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(no-dynamic-in)",
    );
    assert.deepEqual(
      dynamicIn.map((diagnostic) => diagnostic.labels?.[0]?.span?.line).sort(),
      [4, 5],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/src/dynamicIn.ts"));

    write("apps/web/features/a.ts", 'import { b } from "./b"; export const a = () => b;\n');
    write("apps/web/features/b.ts", 'import { a } from "./a"; export const b = () => a;\n');
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /import\(no-cycle\)/);
    rmSync(join(fixture, "apps/web/features/a.ts"));
    rmSync(join(fixture, "apps/web/features/b.ts"));

    write(
      "apps/web/features/browser/server/requestBodyProbe.ts",
      `
type NextRequest = Request;
export async function badText(request: Request) { return request.text(); }
export async function badJson(incoming: NextRequest) { return incoming.json(); }
export async function badClone(req: Request) { return req.clone().arrayBuffer(); }
export async function badWrap(request: Request) { return new Response(request.body).text(); }
export async function badAlias(request: Request) { const incoming = request; return incoming.json(); }
export async function badCloneAlias(request: Request) { const cloned = request.clone(); return cloned.json(); }
export async function badWrapAlias(request: Request) { const wrapped = new Response(request.body); return wrapped.text(); }
export async function badBodyAlias(request: Request) { const body = request.body; return new Response(body).json(); }
export async function badAsserted(request: Request) { return (request as Request).text(); }
export async function okFetch() {
  const response = await fetch("https://example.test/data");
  return response.json();
}
export async function okTypedResponse(request: Response) { return request.text(); }
export async function okResponseAlias(request: Response) { const copy = request; return copy.text(); }
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const bodyDiagnostics = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "genomebrowser(no-unbounded-request-body)" &&
        diagnostic.severity === "error",
    );
    assert.deepEqual(
      bodyDiagnostics.map((diagnostic) => diagnostic.labels?.[0]?.span?.line).sort((a, b) => a - b),
      [3, 4, 5, 6, 7, 8, 9, 10, 11],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/features/browser/server/requestBodyProbe.ts"));
    write(
      "apps/web/agent/requestBodyProbe.ts",
      `
export async function badAgentJson(request: Request) { return request.json(); }
export async function okAgentFetch() {
  const response = await fetch("https://example.test/data");
  return response.json();
}
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const agentBodyDiagnostics = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "genomebrowser(no-unbounded-request-body)" &&
        diagnostic.severity === "error",
    );
    assert.deepEqual(
      agentBodyDiagnostics.map((diagnostic) => diagnostic.labels?.[0]?.span?.line),
      [2],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/agent/requestBodyProbe.ts"));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("allowedFeatureDeps is strictly acyclic", () => {
  assert.equal(findFeatureDepCycle(allowedFeatureDeps), null);
  assert.deepEqual(findFeatureDepCycle({ a: ["b"], b: ["a"] }), ["a", "b", "a"]);
  assert.deepEqual(findFeatureDepCycle({ a: ["b"], b: ["c"], c: ["a"] }), ["a", "b", "c", "a"]);
});

test("Eve Nitro agent modules never transitively import server-only, database, React, MUI, or TSX", () => {
  assert.deepEqual(
    findTransitiveForbiddenImports(root, ["apps/web/agent"], {
      isForbiddenPackage: isEveForbiddenPackage,
      isForbiddenFile: isTsxPath,
    }),
    [],
  );

  const fixture = mkdtempSync(join(tmpdir(), "genomebrowser-nitro-"));
  const write = (path, source) => {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), source);
  };
  try {
    write("apps/web/platform/server/db.ts", 'import "server-only";\nexport type Db = unknown;\n');
    write(
      "apps/web/features/sessions/server/table.ts",
      'import { pgTable } from "drizzle-orm/pg-core";\nexport const t = pgTable;\n',
    );
    write(
      "apps/web/features/browser/Widget.tsx",
      'import React from "react";\nexport const W = React;\n',
    );
    write(
      "apps/web/features/agent/server/helper.ts",
      'export { type Db } from "../../../platform/server/db";\nimport "../../../platform/server/db";\n',
    );
    write(
      "apps/web/features/agent/server/dbHelper.ts",
      'import { t } from "../../sessions/server/table";\nexport const x = t;\n',
    );
    write(
      "apps/web/features/agent/server/uiHelper.ts",
      'import { W } from "../../browser/Widget";\nexport const u = W;\n',
    );
    write(
      "apps/web/agent/typeOnlyOk.ts",
      'import type { Db } from "../platform/server/db";\nexport type X = Db;\n',
    );
    write(
      "apps/web/agent/entry.ts",
      [
        'import { type Db } from "../platform/server/db";',
        'import "../features/agent/server/helper";',
        'import "../features/agent/server/dbHelper";',
        'import "../features/agent/server/uiHelper";',
        "export type Y = Db;",
      ].join("\n") + "\n",
    );
    assert.deepEqual(
      findTransitiveForbiddenImports(fixture, ["apps/web/agent"], {
        isForbiddenPackage: isEveForbiddenPackage,
        isForbiddenFile: isTsxPath,
      }),
      [
        [
          "apps/web/agent/entry.ts",
          "apps/web/features/agent/server/uiHelper.ts",
          "apps/web/features/browser/Widget.tsx",
        ],
        [
          "apps/web/agent/entry.ts",
          "apps/web/features/agent/server/helper.ts",
          "apps/web/platform/server/db.ts",
          "server-only",
        ],
        [
          "apps/web/agent/entry.ts",
          "apps/web/features/agent/server/dbHelper.ts",
          "apps/web/features/sessions/server/table.ts",
          "drizzle-orm/pg-core",
        ],
      ],
    );
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("feature command modules never transitively import React, MUI, browser/tracks packages, reader, server-only, or TSX", () => {
  const commandDirs = findFeatureCommandDirs(root);
  assert.ok(commandDirs.length > 0, "expected at least one features/*/commands directory");
  assert.deepEqual(
    findTransitiveForbiddenImports(root, commandDirs, {
      isForbiddenPackage: isCommandForbiddenPackage,
      isForbiddenFile: isTsxPath,
    }),
    [],
  );

  const fixture = mkdtempSync(join(tmpdir(), "genomebrowser-commands-"));
  const write = (path, source) => {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), source);
  };
  try {
    write(
      "apps/web/features/browser/coreOk.ts",
      'import { sortTracks } from "@weng-lab/genomebrowser/track-order";\nimport type { TrackSet } from "@weng-lab/genomebrowser";\nexport const ok = sortTracks;\nexport type T = TrackSet;\n',
    );
    write(
      "apps/web/features/browser/badCore.ts",
      'import { GenomeBrowser } from "@weng-lab/genomebrowser";\nexport const b = GenomeBrowser;\n',
    );
    write(
      "apps/web/features/browser/badUi.ts",
      'import Box from "@mui/material/Box";\nexport const box = Box;\n',
    );
    write("apps/web/features/browser/View.tsx", "export const View = () => null;\n");
    write(
      "apps/web/features/browser/commands/ok.ts",
      'import { ok } from "../coreOk";\nimport type { BrowserImage } from "@weng-lab/genomebrowser";\nexport type Img = BrowserImage;\nexport const run = ok;\n',
    );
    write(
      "apps/web/features/browser/commands/bad.ts",
      'import { b } from "../badCore";\nimport { box } from "../badUi";\nimport { View } from "../View";\nexport const all = [b, box, View];\n',
    );
    assert.deepEqual(
      findTransitiveForbiddenImports(fixture, findFeatureCommandDirs(fixture), {
        isForbiddenPackage: isCommandForbiddenPackage,
        isForbiddenFile: isTsxPath,
      }),
      [
        ["apps/web/features/browser/commands/bad.ts", "apps/web/features/browser/View.tsx"],
        [
          "apps/web/features/browser/commands/bad.ts",
          "apps/web/features/browser/badCore.ts",
          "@weng-lab/genomebrowser",
        ],
        [
          "apps/web/features/browser/commands/bad.ts",
          "apps/web/features/browser/badUi.ts",
          "@mui/material/Box",
        ],
      ],
    );
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("path policy reports names that differ only in letter case", () => {
  assert.deepEqual(
    findCaseCollisions([
      "apps/web/agent/RemoteControl.tsx",
      "apps/web/agent/remoteControl.ts",
      "docs/Guide.md",
      "docs/guide.md",
      "apps/Web/page.tsx",
    ]),
    [
      ["apps/web/agent/RemoteControl.tsx", "apps/web/agent/remoteControl.ts"],
      ["apps/Web/", "apps/web/"],
      ["docs/Guide.md", "docs/guide.md"],
    ].map((group) => group.sort()),
  );
  assert.deepEqual(
    findCaseCollisions([
      "apps/web/agent/remoteControl.ts",
      "apps/web/agent/remoteControl.test.ts",
      "apps/web/agent/index.ts",
      "apps/web/agent/index.css",
      "apps/web/agent.ts",
    ]),
    [],
  );
});

test("doc link policy reports links to missing files and headings", () => {
  const files = new Map([
    [
      "docs/README.md",
      [
        "[ok](guide.md#set-up-a-track) [code heading](guide.md#trackprops)",
        "[same page](#docs) [external](https://example.test/missing) [asset](../tools/x.mjs)",
        "[gone](removed.md) [stale](guide.md#old-heading)",
        "`[in code](nowhere.md)`",
        "```md",
        "[in a fence](nowhere.md)",
        "```",
        "# Docs",
      ].join("\n"),
    ],
    ["docs/guide.md", "# Guide\n\n## Set up a track\n\n### `TrackProps`\n"],
  ]);
  assert.deepEqual(
    findBrokenLinks(files, (path) => path === "tools/x.mjs"),
    [
      ["docs/README.md", "removed.md"],
      ["docs/README.md", "guide.md#old-heading"],
    ],
  );
});

test("URL host policy accepts reserved and known hosts and reports invented ones", () => {
  const files = new Map([
    [
      "docs/example.md",
      [
        "https://example.test/a.bigWig https://data.example.test/b.bb http://localhost:3000",
        "https://users.wenglab.org/x.bigWig https://example.org/y YOUR_URL_HERE",
        "https://encode-data.org/signal.bigWig https://Example.COM/z",
      ].join("\n"),
    ],
  ]);
  assert.deepEqual(findUnknownHosts(files), [["docs/example.md", "encode-data.org"]]);
});
