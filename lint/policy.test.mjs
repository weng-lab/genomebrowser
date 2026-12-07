import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findBrokenLinks } from "./doc-links.mjs";
import { findCaseCollisions } from "./path-case.mjs";
import { findUnknownHosts } from "./url-hosts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const oxlint = join(root, "node_modules/.bin/oxlint");
const config = readFileSync(join(root, ".oxlintrc.json"), "utf8");

function toPosix(filePath) {
  return filePath.replaceAll("\\", "/");
}

// Exercise the actual CLI/config seam, including package-local config discovery.
// Generated fixtures stay outside the workspace so forbidden examples cannot leak into lint/build.
test("workspace lint policy rejects forbidden imports and enforces repository rules", () => {
  const fixture = mkdtempSync(join(tmpdir(), "genomebrowser-lint-"));
  const write = (path, source) => {
    mkdirSync(dirname(join(fixture, path)), { recursive: true });
    writeFileSync(join(fixture, path), source);
  };
  try {
    write(".oxlintrc.json", config);
    write("lint/oxlint-plugin.mjs", readFileSync(join(root, "lint/oxlint-plugin.mjs"), "utf8"));
    cpSync(join(root, "lint/rules"), join(fixture, "lint/rules"), { recursive: true });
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
      ["packages/tracks/test/core/probe.ts", "../../src/bam/tooltip", true],
      ["packages/tracks/test/probe.ts", "@weng-lab/genomebrowser", true],
    ];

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

    const runOxlint = (cwd) => {
      const result = spawnSync(oxlint, [".", "--format", "json"], { cwd, encoding: "utf8" });
      assert.ok(result.stdout.startsWith("{"), result.stdout + result.stderr);
      return JSON.parse(result.stdout);
    };

    const checkRun = (cwd, prefix) => {
      const report = runOxlint(cwd);
      const diagnosticsByKey = new Map();
      for (const diagnostic of report.diagnostics) {
        if (diagnostic.code !== "eslint(no-restricted-imports)") continue;
        const relFile = prefix
          ? `${prefix}/${toPosix(diagnostic.filename)}`
          : toPosix(diagnostic.filename);
        const line = diagnostic.labels?.[0]?.span?.line ?? 1;
        diagnosticsByKey.set(`${relFile}:${line}`, diagnostic);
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
        }
      }
    };

    checkRun(fixture, "");
    for (const packageDir of packageDirs) {
      checkRun(join(fixture, packageDir), packageDir);
    }

    for (const path of byFile.keys()) {
      rmSync(join(fixture, path));
    }

    write(
      "packages/core/src/probe.ts",
      "export const value = 1; // oxlint-disable-line no-debugger\n",
    );
    let result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused oxlint-disable directive/);
    rmSync(join(fixture, "packages/core/src/probe.ts"));

    write(
      "packages/core/src/probe.ts",
      "export const value = 1; // eslint-disable-line no-debugger\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused eslint-disable directive/);
    rmSync(join(fixture, "packages/core/src/probe.ts"));

    write(
      "packages/core/src/violations.ts",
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
      cwd: join(fixture, "packages/core"),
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
    rmSync(join(fixture, "packages/core/src/violations.ts"));

    write(
      "packages/core/src/handled.ts",
      'Promise.reject(new Error("handled")).catch(() => {});\n',
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    assert.equal(
      JSON.parse(result.stdout).diagnostics.filter((diagnostic) => diagnostic.severity === "error")
        .length,
      0,
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/src/handled.ts"));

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
        "[same page](#docs) [external](https://example.test/missing) [asset](../lint/x.mjs)",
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
    findBrokenLinks(files, (path) => path === "lint/x.mjs"),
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
