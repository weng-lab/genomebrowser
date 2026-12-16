import type { OxlintConfig } from "oxlint";
import root, { testRules } from "../../oxlint.config.mts";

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
    { files: ["test/**"], rules: testRules },
  ],
} satisfies OxlintConfig;
