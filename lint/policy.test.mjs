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
import { findExportIndexIssues } from "./doc-exports.mjs";
import { findBrokenLinks, findEscapingPackageDocLinks } from "./doc-links.mjs";
import { findCommittedMediaFiles } from "./media-files.mjs";
import { findCaseCollisions } from "./path-case.mjs";
import { findUnknownHosts } from "./url-hosts.mjs";
import { findWorkspaceDepViolations } from "./workspace-deps.mjs";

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
      "export const value = 1; // oxlint-disable-line no-debugger -- intentional test\n",
    );
    let result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused oxlint-disable directive/);
    rmSync(join(fixture, "packages/core/src/probe.ts"));

    write(
      "packages/core/src/probe.ts",
      "export const value = 1; // eslint-disable-line no-debugger -- intentional test\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    assert.match(result.stdout, /Unused eslint-disable directive/);
    rmSync(join(fixture, "packages/core/src/probe.ts"));

    write(
      "packages/core/src/disableReasonProbe.ts",
      [
        "// oxlint-disable-next-line no-debugger",
        "export const a = 1;",
        "// oxlint-disable-next-line",
        "export const b = 2;",
        "// eslint-disable-next-line no-debugger --",
        "export const c = 3;",
        "// oxlint-disable-next-line no-debugger -- legitimate reason",
        "debugger;",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    const disableReasonDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(require-disable-reason)",
    );
    assert.deepEqual(
      disableReasonDiags
        .map((diagnostic) => diagnostic.labels?.[0]?.span?.line)
        .sort((a, b) => a - b),
      [1, 3, 5],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/src/disableReasonProbe.ts"));

    write(
      "packages/tracks/src/globalListenerProbe.ts",
      [
        "export function bad(fn: () => void) {",
        '  window.addEventListener("resize", fn);',
        '  document.addEventListener("keydown", fn);',
        "}",
        "export function ok(el: HTMLElement, fn: () => void) {",
        '  el.addEventListener("click", fn);',
        "}",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/tracks"),
      encoding: "utf8",
    });
    const globalListenerDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(no-track-global-listeners)",
    );
    assert.deepEqual(
      globalListenerDiags
        .map((diagnostic) => diagnostic.labels?.[0]?.span?.line)
        .sort((a, b) => a - b),
      [2, 3],
      result.stdout,
    );
    rmSync(join(fixture, "packages/tracks/src/globalListenerProbe.ts"));

    write(
      "packages/tracks/src/example/render.tsx",
      [
        'import { useInteraction, useTooltip } from "@weng-lab/genomebrowser";',
        "export function Bad() {",
        "  const interaction = useInteraction();",
        "  const tooltip = useTooltip();",
        "  return <g data-i={String(Boolean(interaction))} data-t={String(Boolean(tooltip))} />;",
        "}",
        "export function TooltipOnly() {",
        "  const tooltip = useTooltip();",
        "  return <g data-t={String(Boolean(tooltip))} />;",
        "}",
      ].join("\n") + "\n",
    );
    write(
      "packages/tracks/src/shared/render.tsx",
      [
        'import { useInteraction, useTooltip } from "@weng-lab/genomebrowser";',
        "export function SharedHelper() {",
        "  const interaction = useInteraction();",
        "  const tooltip = useTooltip();",
        "  return <g data-i={String(Boolean(interaction))} data-t={String(Boolean(tooltip))} />;",
        "}",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/tracks"),
      encoding: "utf8",
    });
    const featureEventDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(prefer-feature-events)",
    );
    assert.deepEqual(
      featureEventDiags.map((diagnostic) => [
        toPosix(diagnostic.filename),
        diagnostic.labels?.[0]?.span?.line,
      ]),
      [["src/example/render.tsx", 3]],
      result.stdout,
    );
    rmSync(join(fixture, "packages/tracks/src/example"), { recursive: true, force: true });
    rmSync(join(fixture, "packages/tracks/src/shared"), { recursive: true, force: true });

    write(
      "packages/core/src/publicSecretProbe.ts",
      [
        "declare const process: { env: Record<string, string | undefined> };",
        "export const bad1 = process.env.NEXT_PUBLIC_SCREEN_API_KEY;",
        "export const bad2 = process.env.VITE_SECRET_TOKEN;",
        'export const bad3 = process.env["NEXT_PUBLIC_DATABASE_URL"];',
        "export const ok1 = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;",
        "export const ok2 = process.env.SCREEN_API_KEY;",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    const publicSecretDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(no-public-secret-env)",
    );
    assert.deepEqual(
      publicSecretDiags
        .map((diagnostic) => diagnostic.labels?.[0]?.span?.line)
        .sort((a, b) => a - b),
      [2, 3, 4],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/src/publicSecretProbe.ts"));

    write(
      "packages/core/test/snapshotBad.test.ts",
      [
        "declare const expect: (value: unknown) => {",
        "  toMatchSnapshot(): void;",
        "  toMatchInlineSnapshot(s: string): void;",
        "  toMatchFileSnapshot(path?: string): void;",
        "};",
        "declare const dynamicPath: string;",
        "expect({}).toMatchSnapshot();",
        'expect({}).toMatchInlineSnapshot("{}");',
        'expect("x").toMatchFileSnapshot("out.json");',
        'expect("<svg/>").toMatchFileSnapshot(dynamicPath);',
        'expect("<svg/>").toMatchFileSnapshot();',
        'expect("<svg/>").toMatchFileSnapshot("out.svg");',
        'expect("<svg/>").toMatchFileSnapshot(`${dynamicPath}/out.svg`);',
      ].join("\n") + "\n",
    );
    write(
      "packages/core/test/snapshotRenderOk.renders.test.ts",
      [
        'import { renderWithProbe, type Probe, type RenderReport } from "@weng-lab/render-probe";',
        "declare const expect: (value: unknown) => { toMatchInlineSnapshot(s: string): void };",
        "declare const describe: (name: string, fn: () => void) => void;",
        "declare const layout: { measure(): unknown };",
        "declare function makeStateReader(): () => unknown;",
        "function serialize(_probe: Probe) { return { unrelated: true }; }",
        "function measureHelper(probe: Probe) { return probe.measure(() => {}); }",
        "export async function check(probe: Probe, r: RenderReport) {",
        "  const report = await probe.measure(() => {});",
        "  const fromHelper = await measureHelper(probe);",
        "  const bad = serialize(probe);",
        "  expect(r).toMatchInlineSnapshot('{}');",
        "  expect(report.pick('Foo')).toMatchInlineSnapshot('{}');",
        "  expect(fromHelper.pick('Foo')).toMatchInlineSnapshot('{}');",
        "  expect({ unrelated: true }).toMatchInlineSnapshot('{}');",
        "  expect(layout.measure()).toMatchInlineSnapshot('{}');",
        "  expect(bad).toMatchInlineSnapshot('{}');",
        "  expect(serialize(probe)).toMatchInlineSnapshot('{}');",
        "}",
        "describe('a', () => {",
        "  const act = async (probe: Probe) => probe.measure(() => {});",
        "  const snap = (probe: Probe) => probe.measure(() => {});",
        "  void snap;",
        "  async function run() {",
        "    const probe = await renderWithProbe(null);",
        "    expect(await act(probe)).toMatchInlineSnapshot('{}');",
        "  }",
        "  void run;",
        "});",
        "describe('b', () => {",
        "  const act = () => 1;",
        "  void act;",
        "  const snap = makeStateReader();",
        "  expect(snap()).toMatchInlineSnapshot('{}');",
        "  const report = { unrelated: true };",
        "  expect(report).toMatchInlineSnapshot('{}');",
        "});",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    const snapshotDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) => diagnostic.code === "genomebrowser(no-arbitrary-snapshots)",
    );
    assert.deepEqual(
      snapshotDiags
        .map((diagnostic) => [toPosix(diagnostic.filename), diagnostic.labels?.[0]?.span?.line])
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]),
      [
        ["test/snapshotBad.test.ts", 7],
        ["test/snapshotBad.test.ts", 8],
        ["test/snapshotBad.test.ts", 9],
        ["test/snapshotBad.test.ts", 10],
        ["test/snapshotBad.test.ts", 11],
        ["test/snapshotRenderOk.renders.test.ts", 15],
        ["test/snapshotRenderOk.renders.test.ts", 16],
        ["test/snapshotRenderOk.renders.test.ts", 17],
        ["test/snapshotRenderOk.renders.test.ts", 18],
        ["test/snapshotRenderOk.renders.test.ts", 34],
        ["test/snapshotRenderOk.renders.test.ts", 36],
      ],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/test/snapshotBad.test.ts"));
    rmSync(join(fixture, "packages/core/test/snapshotRenderOk.renders.test.ts"));

    write(
      "packages/ui/src/staticIdProbe.tsx",
      [
        "export function Bad({ id }: { id: string }) {",
        '  return <div id="hardcoded-error"><span id={id} /></div>;',
        "}",
      ].join("\n") + "\n",
    );
    write(
      "packages/ui/src/deprecatedMuiProbe.tsx",
      [
        "declare const TextField: (props: Record<string, unknown>) => null;",
        "declare const Select: (props: Record<string, unknown>) => null;",
        "export function Probe() {",
        '  return <><TextField inputProps={{ maxLength: 10 }} FormHelperTextProps={{ role: "alert" }} slotProps={{ htmlInput: {} }} /><Select inputProps={{ "aria-label": "x" }} /></>;',
        "}",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/ui"),
      encoding: "utf8",
    });
    const uiNewDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "genomebrowser(no-static-jsx-id)" ||
        diagnostic.code === "genomebrowser(no-deprecated-mui-props)",
    );
    assert.deepEqual(
      uiNewDiags
        .map((diagnostic) => [toPosix(diagnostic.filename), diagnostic.code])
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
      [
        ["src/deprecatedMuiProbe.tsx", "genomebrowser(no-deprecated-mui-props)"],
        ["src/deprecatedMuiProbe.tsx", "genomebrowser(no-deprecated-mui-props)"],
        ["src/staticIdProbe.tsx", "genomebrowser(no-static-jsx-id)"],
      ],
      result.stdout,
    );
    rmSync(join(fixture, "packages/ui/src/staticIdProbe.tsx"));
    rmSync(join(fixture, "packages/ui/src/deprecatedMuiProbe.tsx"));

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

    write(
      "packages/ui/src/checkedInputProbe.tsx",
      [
        "export function Bad({ done }: { done: boolean }) {",
        '  return <input type="checkbox" checked={done} />;',
        "}",
        "export function Ok({ done, onChange }: { done: boolean; onChange: () => void }) {",
        '  return <><input type="checkbox" checked={done} onChange={onChange} /><input type="checkbox" checked={done} readOnly /></>;',
        "}",
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/ui"),
      encoding: "utf8",
    });
    const checkedDiags = JSON.parse(result.stdout).diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === "react(checked-requires-onchange-or-readonly)" &&
        diagnostic.severity === "error",
    );
    assert.deepEqual(
      checkedDiags.map((diagnostic) => diagnostic.labels?.[0]?.span?.line),
      [2],
      result.stdout,
    );
    rmSync(join(fixture, "packages/ui/src/checkedInputProbe.tsx"));

    write(
      "packages/core/test/vitestTuning.test.tsx",
      [
        'import { expect, it, test, vi } from "vitest";',
        "declare function expectFetchCounts(count: number): void;",
        "declare function noOp(): void;",
        'test("recognizes custom assertion helpers and optional expect message", () => {',
        "  const spy = vi.fn((x: number) => x + 1);",
        "  expect(spy).toBeDefined();",
        '  if (spy) expect(spy, "optional failure message").toBe(spy);',
        "});",
        'test("helper assertion", () => { expectFetchCounts(1); });',
        'it("namespaced helper assertion", () => {',
        "  const test = { expectResult: (_value: unknown) => {} };",
        "  test.expectResult(1);",
        "});",
        'test("missing assertion", () => { noOp(); });',
        'test("too many expect args", () => {',
        '  expect(1, "msg", "extra").toBe(1);',
        "});",
        'export function RoleOk() { return <div role="status">ok</div>; }',
      ].join("\n") + "\n",
    );
    result = spawnSync(oxlint, [".", "--format", "json"], {
      cwd: join(fixture, "packages/core"),
      encoding: "utf8",
    });
    const vitestTuningDiags = JSON.parse(result.stdout)
      .diagnostics.map((diagnostic) => [
        diagnostic.code,
        diagnostic.severity,
        diagnostic.labels?.[0]?.span?.line,
      ])
      .sort((a, b) => a[2] - b[2] || a[0].localeCompare(b[0]));
    assert.deepEqual(
      vitestTuningDiags,
      [
        ["vitest(expect-expect)", "warning", 14],
        ["vitest(valid-expect)", "warning", 16],
      ],
      result.stdout,
    );
    rmSync(join(fixture, "packages/core/test/vitestTuning.test.tsx"));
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

test("bundled package docs never link outside their own package directory", () => {
  const files = new Map([
    [
      "packages/core/docs/01-gettingStarted/01-firstBrowser.md",
      [
        "[local](../README.md)",
        "[pkg-readme](../../README.md)",
        "[external](https://github.com/weng-lab/genomebrowser)",
        "[escapes-to-repo](../../../../docs/glossary.md)",
        "[escapes-to-sibling](../../../tracks/docs/README.md)",
      ].join("\n"),
    ],
    ["docs/README.md", "[cross-link](../packages/core/README.md)\n"],
  ]);
  assert.deepEqual(findEscapingPackageDocLinks(files), [
    ["packages/core/docs/01-gettingStarted/01-firstBrowser.md", "../../../../docs/glossary.md"],
    ["packages/core/docs/01-gettingStarted/01-firstBrowser.md", "../../../tracks/docs/README.md"],
  ]);
});

test("media policy rejects committed screenshots and videos", () => {
  assert.deepEqual(
    findCommittedMediaFiles([
      "docs/shot.png",
      "apps/web/public/demo.webm",
      "packages/tracks/test/track.svg",
      "README.md",
    ]),
    ["apps/web/public/demo.webm", "docs/shot.png"],
  );
});

test("workspace dependency policy enforces catalogs, workspace:, peers, TypeScript 7, and bundled docs", () => {
  const workspaceYaml = `
catalog:
  "zod": "^4.4.3"
catalogs:
  native:
    "typescript": "7.0.2"
`;
  const violations = findWorkspaceDepViolations({
    workspaceYaml,
    manifests: [
      {
        path: "packages/core/package.json",
        pkg: {
          name: "@weng-lab/genomebrowser",
          dependencies: { zod: "^4.4.3", sharedlib: "^1.0.0", "react-dom": "^19.2.0" },
          devDependencies: { typescript: "catalog:native" },
          peerDependencies: { react: "^19.2.0", "react-dom": "^19.2.0" },
          files: ["dist"],
        },
        hasDocsReadme: true,
        readmeText: "# Core",
      },
      {
        path: "apps/web/package.json",
        pkg: {
          name: "@weng-lab/web",
          private: true,
          dependencies: { "@weng-lab/genomebrowser": "^2.0.0", sharedlib: "^1.0.1" },
          optionalDependencies: { zod: "^4.4.3" },
          devDependencies: { typescript: "catalog:" },
        },
        hasDocsReadme: false,
        readmeText: "",
      },
      {
        path: "packages/create/template/package.json",
        pkg: {
          name: "genomebrowser-app",
          dependencies: { zod: "catalog:" },
        },
        hasDocsReadme: false,
        readmeText: "",
      },
    ],
  });
  assert.ok(violations.some((v) => v.includes('zod" is in pnpm-workspace.yaml catalog')));
  assert.ok(violations.some((v) => v.includes("(optionalDependencies.zod)")));
  assert.ok(violations.some((v) => v.includes('sharedlib" is used in 2 workspace packages')));
  assert.ok(violations.some((v) => v.includes('internal workspace package must use "workspace:"')));
  assert.ok(violations.some((v) => v.includes('mirror required peerDependency "react"')));
  assert.ok(violations.some((v) => v.includes('mirror required peerDependency "react-dom"')));
  assert.ok(
    violations.some((v) =>
      v.includes(
        'must not list peerDependency "react-dom" in dependencies or optionalDependencies',
      ),
    ),
  );
  assert.ok(
    violations.some((v) =>
      v.includes('apps/web/package.json: packages must use "typescript": "catalog:native"'),
    ),
  );
  assert.ok(!violations.some((v) => v.startsWith("packages/core/package.json: packages must use")));
  assert.ok(violations.some((v) => v.includes("starter template must pin its own versions")));
  assert.ok(violations.some((v) => v.includes('does not include "docs"')));
  assert.ok(
    violations.some((v) => v.includes("node_modules/@weng-lab/genomebrowser/docs/README.md")),
  );
});

test("doc export policy flags public package exports missing from docs/03-reference/README.md", () => {
  const issues = findExportIndexIssues(
    { ".": { types: "./dist/lib.d.ts" } },
    [
      "## Browse by area",
      "",
      "Mentions `helper` in prose only.",
      "",
      "## Public export index",
      "",
      "| Area | Exports | Reference |",
      "| --- | --- | --- |",
      "| Core | `Alpha`, `Beta`, `PublicAlias` | [Alpha](Alpha.md) (`UndocumentedType`) |",
      "",
      "```ts",
      "const x = `helper`;",
      "```",
    ].join("\n"),
    () =>
      [
        'export { Alpha, type Beta, Internal as PublicAlias } from "./a";',
        "export function helper() {}",
        "export type UndocumentedType = string;",
      ].join("\n"),
  );
  assert.deepEqual(issues, [
    ["missing", "root", "helper"],
    ["missing", "root", "UndocumentedType"],
  ]);
});

test("the export index must list each export under the import that supplies it", () => {
  const sources = new Map([
    ["src/lib.ts", "export { sharedName, main } from './main';"],
    ["src/trackOrder.ts", "export type { Track, sharedName } from './types';"],
    ["src/signal/index.ts", "export const signalModule = {}; export async function checkFile() {}"],
  ]);
  const issues = findExportIndexIssues(
    {
      ".": { types: "./dist/src/lib.d.ts" },
      "./track-order": { types: "./dist/src/trackOrder.d.ts" },
      "./signal": { types: "./dist/src/signal/index.d.ts" },
      "./schema.json": "./schemas/schema.json",
    },
    [
      "## Public export index",
      "",
      "| Import | Exports |",
      "| --- | --- |",
      "| `root` | `main`, `sharedName`, `signalModule` |",
      "| `/track-order` | `Track` |",
      "| `/signal` | `signalModule` |",
      "| `/schema.json` | JSON schema asset |",
    ].join("\n"),
    (path) => sources.get(path),
  );
  assert.deepEqual(issues, [
    ["stale", "root", "signalModule"],
    ["missing", "/track-order", "sharedName"],
    ["missing", "/signal", "checkFile"],
  ]);
});

test("the export index follows renamed declarations, removed entries, and schema assets", () => {
  const issues = findExportIndexIssues(
    { ".": { types: "./dist/lib.d.ts" }, "./schema.json": "./schemas/schema.json" },
    [
      "## Public export index",
      "",
      "| Import | Exports |",
      "| --- | --- |",
      "| `root` | `first`, `oldName` |",
      "| `/retired` | `oldHelper` |",
    ].join("\n"),
    () => 'export const first = 1, newName = "export type Example = number";',
  );
  assert.deepEqual(issues, [
    ["missing", "root", "newName"],
    ["stale", "root", "oldName"],
    ["missing", "/schema.json"],
    ["stale", "/retired"],
  ]);
});
