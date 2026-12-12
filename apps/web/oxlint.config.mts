import type { OxlintConfig } from "oxlint";
import root, { testImportRestriction } from "../../oxlint.config.mts";

const testFiles = ["test/**", "**/*.test.*", "**/*.spec.*"];

export default {
  extends: [root],
  // Keep strict callback parameters in the app. Converting published methods to
  // properties would break consumers that implement them with narrower parameters.
  rules: { "typescript/method-signature-style": ["error", "property"] },
  ignorePatterns: root.ignorePatterns,
  jsPlugins: [import.meta.resolve("./lint/oxlint-plugin.mjs")],
  overrides: [
    {
      files: ["**"],
      excludeFiles: ["lint/**", ...testFiles],
      rules: { "web/import-boundaries": "error" },
    },
    {
      files: ["agent/**", "app/api/**", "features/*/server/**", "platform/server/**", "server.ts"],
      excludeFiles: ["platform/server/readJsonBody.ts", ...testFiles],
      rules: { "web/no-unbounded-request-body": "error" },
    },
    {
      files: ["{agent,app,features,platform,shared}/**", "server.ts"],
      rules: { "import/no-cycle": "error" },
    },
    {
      files: ["app/**", "features/**", "platform/**"],
      excludeFiles: ["platform/color.ts", "**/*.test.*", "**/*.spec.*"],
      rules: { "web/use-hex-color-schema": "error" },
    },
    {
      files: ["app/**", "features/**", "shared/workspace/**", "design/**"],
      excludeFiles: ["**/*.test.*", "**/*.spec.*"],
      rules: { "web/use-ui-primitives": "error" },
    },
    {
      files: ["test/**"],
      rules: {
        // As in the root config's test override: test doubles hand their members to hooks.
        "typescript/unbound-method": "off",
        // As in the root config's test override: helpers stay next to the test that uses them.
        "unicorn/consistent-function-scoping": "off",
        // As in the root config's test override: Vitest matchers, mocks, and JSON.parse return any.
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
        "typescript/no-non-null-assertion": "off",
        "genomebrowser/no-arbitrary-snapshots": "error",
        "no-restricted-imports": ["error", { patterns: [testImportRestriction] }],
      },
    },
  ],
} satisfies OxlintConfig;
