import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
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
import { allowedFeatureDeps } from "./rules/import-boundaries.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const oxlint = join(root, "node_modules/.bin/oxlint");
const rootConfig = readFileSync(join(root, ".oxlintrc.json"), "utf8");
const webConfig = readFileSync(join(root, "apps/web/.oxlintrc.json"), "utf8");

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
  return entries.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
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
  return dirs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

// Exercise the actual CLI/config seam, including nested apps/web/.oxlintrc.json discovery.
// Generated fixtures stay outside the workspace so forbidden examples cannot leak into lint/build.
await test("web lint policy rejects forbidden imports and enforces web rules", () => {
  const fixture = mkdtempSync(join(tmpdir(), "genomebrowser-web-lint-"));
  const write = (path, source) => {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), source);
  };
  try {
    write(".oxlintrc.json", rootConfig);
    write("lint/oxlint-plugin.mjs", readFileSync(join(root, "lint/oxlint-plugin.mjs"), "utf8"));
    cpSync(join(root, "lint/rules"), join(fixture, "lint/rules"), { recursive: true });

    write("apps/web/.oxlintrc.json", webConfig);
    write(
      "apps/web/lint/oxlint-plugin.mjs",
      readFileSync(join(root, "apps/web/lint/oxlint-plugin.mjs"), "utf8"),
    );
    cpSync(join(root, "apps/web/lint/rules"), join(fixture, "apps/web/lint/rules"), {
      recursive: true,
    });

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
      ["apps/web/features/collections/probe.ts", "../browser/region", true],
      ["apps/web/features/collections/server/probe.ts", "../../account/server/identity", true],
      ["apps/web/features/collections/probe.ts", "../sessions/schema", false],
      ["apps/web/features/browser/probe.ts", "../collections/schema", false],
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
      ["apps/web/features/browser/commands/probe.ts", "@weng-lab/genomebrowser/genome", true],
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

      // web test imports stay on public package exports
      ["apps/web/test/probe.ts", "../../../packages/core/src/lib", false],
    ];

    const byFile = new Map();
    for (const [path, imported, allowed] of cases) {
      const list = byFile.get(path) ?? [];
      list.push({ line: list.length + 1, imported, allowed });
      byFile.set(path, list);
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
      diagnostic.code === "web(import-boundaries)";

    const checkRun = (cwd, prefix) => {
      const report = runOxlint(cwd);
      const diagnosticsByKey = new Map();
      for (const diagnostic of report.diagnostics) {
        if (!isBoundaryDiagnostic(diagnostic)) continue;
        const relFile = prefix
          ? `${prefix}/${toPosix(diagnostic.filename)}`
          : toPosix(diagnostic.filename);
        const line = diagnostic.labels?.[0]?.span?.line ?? 1;
        diagnosticsByKey.set(`${relFile}:${line}`, diagnostic);
      }

      for (const [path, entries] of byFile) {
        for (const { line, imported, allowed } of entries) {
          const hit = diagnosticsByKey.get(`${path}:${line}`);
          assert.equal(
            Boolean(hit),
            !allowed,
            `${path}:${line} -> ${imported} (cwd ${cwd}): ${hit ? hit.message : "unexpectedly allowed"}`,
          );
          if (!allowed && !path.startsWith("apps/web/test/")) {
            assert.equal(hit.code, "web(import-boundaries)");
          }
        }
      }

      assert.equal(
        diagnosticsByKey.get("apps/web/features/browser/commands/importTsx.ts:1")?.code,
        "web(import-boundaries)",
        `extensionless .tsx import from commands/ should fail (cwd ${cwd})`,
      );
      assert.equal(
        diagnosticsByKey.get("apps/web/features/browser/commands/importJsToTsx.ts:1")?.code,
        "web(import-boundaries)",
        `.js-specifier import resolving to .tsx from commands/ should fail (cwd ${cwd})`,
      );
      assert.equal(
        diagnosticsByKey.get("apps/web/features/browser/commands/badCommand.tsx:1")?.code,
        "web(import-boundaries)",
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
        "web(import-boundaries)",
        `extensionless .tsx import from agent/ should fail (cwd ${cwd})`,
      );
    };

    checkRun(fixture, "");
    checkRun(join(fixture, "apps/web"), "apps/web");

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

    // Confirm apps/web/.oxlintrc.json inherits root options, built-in rules, and genomebrowser rules.
    write(
      "apps/web/features/probe.ts",
      "export const value = 1; // oxlint-disable-line no-debugger -- intentional test\n",
    );
    let result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused oxlint-disable directive/);
    rmSync(join(fixture, "apps/web/features/probe.ts"));

    write(
      "apps/web/features/violations.ts",
      `
import { useEffect } from "react";
const unused = 1;
export function useProbe(value: number) { useEffect(() => { console.log(value); }, []); }
Promise.reject(new Error("bare"));
export const dynIn = (field: string, record: object) => field in record;
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const inheritedDiagnostics = JSON.parse(result.stdout).diagnostics;
    for (const code of [
      "eslint(no-unused-vars)",
      "react-hooks(exhaustive-deps)",
      "typescript(no-floating-promises)",
      "genomebrowser(no-dynamic-in)",
    ]) {
      assert.ok(
        inheritedDiagnostics.some(
          (diagnostic) => diagnostic.code === code && diagnostic.severity === "error",
        ),
        `${code}: ${result.stdout}`,
      );
    }
    rmSync(join(fixture, "apps/web/features/violations.ts"));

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
        diagnostic.code === "web(no-unbounded-request-body)" && diagnostic.severity === "error",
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
        diagnostic.code === "web(no-unbounded-request-body)" && diagnostic.severity === "error",
    );
    assert.deepEqual(
      agentBodyDiagnostics.map((diagnostic) => diagnostic.labels?.[0]?.span?.line),
      [2],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/agent/requestBodyProbe.ts"));

    write("apps/web/features/browser/hexDupProbe.ts", "export const re = /^#[0-9a-f]{6}$/i;\n");
    write("apps/web/platform/color.ts", "export const re = /^#[0-9a-f]{6}$/i;\n");
    write(
      "apps/web/features/browser/uiPrimitiveProbe.tsx",
      `
import Button from "@mui/material/Button";
import { TextField, Box } from "@mui/material";
import Dialog from "@mui/material/Dialog";
import type { ButtonProps } from "@mui/material/Button";
export const probe = [Button, TextField, Box, Dialog];
export type P = ButtonProps;
`,
    );
    write(
      "apps/web/shared/ui/uiPrimitiveAllowed.tsx",
      `
import Button from "@mui/material/Button";
export const ok = Button;
`,
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const hexDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "web(use-hex-color-schema)",
    );
    assert.deepEqual(
      hexDiags.map((diagnostic) => toPosix(diagnostic.filename)),
      ["features/browser/hexDupProbe.ts"],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/features/browser/hexDupProbe.ts"));
    rmSync(join(fixture, "apps/web/platform/color.ts"));
    const uiDiagnostics = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "web(use-ui-primitives)" && diagnostic.severity === "error",
    );
    assert.deepEqual(
      uiDiagnostics.map((diagnostic) => [
        toPosix(diagnostic.filename),
        diagnostic.labels?.[0]?.span?.line,
      ]),
      [
        ["features/browser/uiPrimitiveProbe.tsx", 2],
        ["features/browser/uiPrimitiveProbe.tsx", 3],
        ["features/browser/uiPrimitiveProbe.tsx", 4],
      ],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/features/browser/uiPrimitiveProbe.tsx"));
    rmSync(join(fixture, "apps/web/shared/ui/uiPrimitiveAllowed.tsx"));

    write(
      "apps/web/features/browser/asyncClientProbe.tsx",
      [
        '"use client";',
        "export default async function BadClient() {",
        '  const value = await Promise.resolve("ok");',
        '  return <img src="/demo.png" alt={value} />;',
        "}",
      ].join("\n") + "\n",
    );
    write(
      "apps/web/features/browser/asyncServerProbe.tsx",
      [
        "export default async function OkServer() {",
        '  const value = await Promise.resolve("ok");',
        '  return <img src="/demo.png" alt={value} />;',
        "}",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "apps/web"),
      encoding: "utf8",
    });
    const nextDiags = JSON.parse(result.stdout).diagnostics.filter((diagnostic) =>
      diagnostic.code.startsWith("next("),
    );
    assert.deepEqual(
      nextDiags.map((diagnostic) => [
        toPosix(diagnostic.filename),
        diagnostic.code,
        diagnostic.severity,
      ]),
      [["features/browser/asyncClientProbe.tsx", "next(no-async-client-component)", "error"]],
      result.stdout,
    );
    rmSync(join(fixture, "apps/web/features/browser/asyncClientProbe.tsx"));
    rmSync(join(fixture, "apps/web/features/browser/asyncServerProbe.tsx"));
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

await test("allowedFeatureDeps is strictly acyclic", () => {
  assert.equal(findFeatureDepCycle(allowedFeatureDeps), null);
  assert.deepEqual(findFeatureDepCycle({ a: ["b"], b: ["a"] }), ["a", "b", "a"]);
  assert.deepEqual(findFeatureDepCycle({ a: ["b"], b: ["c"], c: ["a"] }), ["a", "b", "c", "a"]);
});

await test("Eve Nitro agent modules never transitively import server-only, database, React, MUI, or TSX", () => {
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

await test("feature command modules never transitively import React, MUI, browser/tracks packages, reader, server-only, or TSX", () => {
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
      'import { hg38 } from "@weng-lab/genomebrowser/genome";\nimport { sortTrackItems } from "@weng-lab/genomebrowser/track-order";\nimport type { TrackSet } from "@weng-lab/genomebrowser";\nexport const ok = [hg38, sortTrackItems];\nexport type T = TrackSet;\n',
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
