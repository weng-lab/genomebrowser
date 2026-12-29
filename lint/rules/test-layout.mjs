import { dirname, resolve } from "node:path";

const grouped = new Set(["apps/web", "packages/core", "packages/tracks"]);
const hosts = {
  "apps/web": { folder: "e2e/", suffix: ".spec.mts", fixture: "workspace.mts" },
  "packages/tracks": { folder: "test/browser/", suffix: ".e2e.ts", fixture: "host" },
};

export const testLayout = {
  meta: {
    type: "problem",
    docs: {
      description: "Place tests where their runner will discover them and use its shared setup.",
    },
    messages: {
      vitest: "Put Vitest tests in {{folder}}/*.test.ts or *.test.tsx.",
      browser: "Put Playwright journeys in {{folder}}*{{suffix}} and import test from {{fixture}}.",
      fixture: "Import test from {{fixture}} so journeys use the shared browser setup.",
      debug:
        "Keep render measurements in debug/*.renders.tsx under core, tracks or web. Run pnpm renders.",
      sleep: "Wait for a visible result or a request in this journey instead of sleeping.",
    },
  },
  create(context) {
    const file = resolve(context.cwd, context.filename).replaceAll("\\", "/");
    const match = file.match(/\/(apps\/web|packages\/[^/]+)\/(.+)$/);
    if (!match) return {};
    const [, workspace, path] = match;
    if (!/^(test|debug|e2e)\//.test(path) && !/\.(test|e2e|spec|renders)\./.test(path)) return {};
    const host = hosts[workspace];
    const browser = host && path.startsWith(host.folder);
    const diagnostic = grouped.has(workspace) && /^debug\/[^/]+\.renders\.tsx$/.test(path);
    const vitest = grouped.has(workspace)
      ? /^test\/.+\/[^/]+\.test\.tsx?$/
      : /^test\/.+\.test\.tsx?$/;

    return {
      Program(node) {
        if (path.includes(".renders.")) {
          if (!diagnostic) context.report({ node, messageId: "debug" });
          return;
        }
        if (path === "lint/policy.test.mjs" || !/\.(?:test|spec|e2e)\.[^/]+$/.test(path)) return;
        if (host && (browser || /\.(?:spec|e2e)\./.test(path))) {
          if (!browser || !path.endsWith(host.suffix)) {
            context.report({ node, messageId: "browser", data: host });
            return;
          }
          const expected = file.slice(0, -path.length) + host.folder + host.fixture;
          const runners = node.body.filter(
            (item) =>
              item.type === "ImportDeclaration" &&
              item.importKind !== "type" &&
              item.specifiers.some((s) => s.importKind !== "type" && s.imported?.name === "test"),
          );
          if (
            runners.length !== 1 ||
            resolve(dirname(file), runners[0].source.value).replaceAll("\\", "/") !== expected
          ) {
            context.report({ node, messageId: "fixture", data: host });
          }
        } else if (!vitest.test(path)) {
          context.report({
            node,
            messageId: "vitest",
            data: { folder: grouped.has(workspace) ? "test/<area>" : "test" },
          });
        }
      },
      ImportDeclaration(node) {
        const source = node.source.value;
        const profiling =
          source === "@weng-lab/render-probe" ||
          source === "@weng-lab/render-probe/setup" ||
          (source === "react" && node.specifiers.some((s) => s.imported?.name === "Profiler"));
        if (profiling && !diagnostic && workspace !== "packages/render-probe") {
          context.report({ node, messageId: "debug" });
        }
      },
      CallExpression(node) {
        if (browser && node.callee.property?.name === "waitForTimeout") {
          context.report({ node, messageId: "sleep" });
        }
      },
    };
  },
};
