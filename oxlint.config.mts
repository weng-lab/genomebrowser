import type { OxlintConfig, OxlintOverride } from "oxlint";

type Library = "core" | "reader" | "tracks" | "ui";

const libraryPackages: Record<Library, string> = {
  core: "@weng-lab/genomebrowser",
  reader: "@weng-lab/genomic-reader",
  tracks: "@weng-lab/genomebrowser-tracks",
  ui: "@weng-lab/genomebrowser-ui",
};
const libraries = Object.keys(libraryPackages) as Library[];

const testFiles = ["**/*.test.*", "**/*.spec.*", "**/__tests__/**"];

/** Tests reach other packages through their public exports. Shared with apps/web. */
export const testImportRestriction = {
  regex:
    "^@weng-lab/[^/]+/(?:src|dist|test)(?:/|$)|^(?:\\.\\./)+(?:packages/)?(?:core|create|reader|render-probe|tracks|ui)/(?:src|dist|test)(?:/|$)",
  message:
    "Tests reach other packages through their public exports, not their src, dist, or test directories.",
};

// Packages render inside host sites, so they never set global styles or a theme.
const hostStyleRestrictions = [
  {
    name: "@mui/material",
    importNames: ["CssBaseline", "ScopedCssBaseline", "GlobalStyles", "ThemeProvider"],
    message:
      "Packages render inside host sites: take styles from the host's theme instead of setting global styles or a theme.",
  },
  {
    name: "@mui/material/styles",
    importNames: ["ThemeProvider"],
    message:
      "Packages render inside host sites: take styles from the host's theme instead of setting a theme.",
  },
  {
    name: "@mui/material/CssBaseline",
    message: "Packages render inside host sites: do not reset the host's global styles.",
  },
  {
    name: "@mui/material/ScopedCssBaseline",
    message: "Packages render inside host sites: do not reset the host's styles.",
  },
  {
    name: "@mui/material/GlobalStyles",
    message: "Packages render inside host sites: do not set global styles.",
  },
  {
    name: "@emotion/react",
    importNames: ["Global", "ThemeProvider"],
    message: "Packages render inside host sites: do not set global styles or a theme.",
  },
];

interface LibraryBoundary {
  /** Libraries this package must not import. render-probe is always forbidden. */
  forbidden: Library[];
  /** Further forbidden npm packages. */
  forbiddenPackages?: string[];
  message: string;
  /** Packages that render UI inside host sites. */
  rendersInHost: boolean;
  rules?: OxlintOverride["rules"];
}

const boundaries: Record<Library, LibraryBoundary> = {
  core: {
    forbidden: ["reader", "tracks", "ui"],
    message:
      "Core and reader are independent foundations; core must not depend on reader, higher-level packages, applications, or test utilities.",
    rendersInHost: true,
    rules: { "genomebrowser/no-static-jsx-id": "error" },
  },
  reader: {
    forbidden: ["core", "tracks", "ui"],
    forbiddenPackages: ["react", "react-dom"],
    message:
      "Reader source must not depend on higher-level packages, applications, or test utilities.",
    rendersInHost: false,
  },
  tracks: {
    forbidden: ["ui"],
    message:
      "Tracks source must not depend on higher-level packages, applications, or test utilities.",
    rendersInHost: true,
    rules: {
      "genomebrowser/no-static-jsx-id": "error",
      "genomebrowser/no-track-global-listeners": "error",
    },
  },
  ui: {
    forbidden: [],
    message: "UI source must not depend on higher-level packages, applications, or test utilities.",
    rendersInHost: true,
    rules: { "genomebrowser/no-static-jsx-id": "error" },
  },
};

function libraryOverride(library: Library): OxlintOverride {
  const { forbidden, forbiddenPackages = [], message, rendersInHost, rules } = boundaries[library];
  const forbiddenDirs = [...forbidden, "render-probe"].join("|");
  const siblingDirs = libraries.filter((other) => other !== library).join("|");
  return {
    files: [`packages/${library}/src/**`],
    excludeFiles: testFiles,
    rules: {
      ...rules,
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@weng-lab/render-probe",
                ...forbidden.map((other) => libraryPackages[other]),
                ...forbiddenPackages,
              ].flatMap((name) => [name, `${name}/**`]),
              message,
            },
            {
              regex: `(?:^|/)apps/|^(?:\\.\\./)+(?:packages/)?(?:${forbiddenDirs})(?:/|$)`,
              message: "Do not bypass package ownership with relative imports.",
            },
            {
              regex: `^@weng-lab/[^/]+/(?:src|dist)(?:/|$)|^(?:\\.\\./)+(?:packages/)?(?:${siblingDirs})/(?:src|dist)(?:/|$)`,
              message: "Import other libraries through their public package exports.",
            },
          ],
          ...(rendersInHost ? { paths: hostStyleRestrictions } : {}),
        },
      ],
    },
  };
}

export default {
  ignorePatterns: ["**/dist/**", "**/node_modules/**"],
  plugins: ["unicorn", "typescript", "oxc", "react", "jsx-a11y", "vitest", "import"],
  jsPlugins: [import.meta.resolve("./lint/oxlint-plugin.mjs")],
  rules: {
    "react/rules-of-hooks": "error",
    "react/jsx-key": "error",
    "react/jsx-no-duplicate-props": "error",
    "react/no-did-mount-set-state": "error",
    "react/globals": "error",
    "react/immutability": "error",
    "react/refs": "error",
    "react/set-state-in-effect": "error",
    "react/error-boundaries": "error",
    "no-debugger": "error",
    "no-constant-condition": "error",
    "no-useless-escape": "error",
    "unicorn/no-new-array": "error",
    "no-async-promise-executor": "error",
    "no-promise-executor-return": "error",
    "no-unsafe-finally": "error",
    "jsx-a11y/alt-text": "error",
    "jsx-a11y/aria-props": "error",
    "jsx-a11y/aria-proptypes": "error",
    "jsx-a11y/aria-role": "error",
    "jsx-a11y/role-has-required-aria-props": "error",
    "jsx-a11y/tabindex-no-positive": "error",
    "jsx-a11y/no-autofocus": "error",
    // Off: SVG has no native button or image, toolbar groups are not form fieldsets, and
    // splitters, two-thumb sliders, and swatch radios need roles no native tag can style.
    "jsx-a11y/prefer-tag-over-role": "off",
    "vitest/no-focused-tests": "error",
    // Vitest takes a failure message as the second argument.
    "vitest/valid-expect": ["error", { maxArgs: 2 }],
    "vitest/no-standalone-expect": "error",
    "vitest/require-to-throw-message": "error",
    // Off: table-driven tests branch per case on purpose, and every branch runs for some case.
    "vitest/no-conditional-expect": "off",
    // Off for now: 251 untyped vi.fn() calls and no autofix. Typing them would let
    // toHaveBeenCalledWith check arguments; that belongs in its own change.
    "vitest/require-mock-type-parameters": "off",
    // Tests also assert through expect-named helpers such as expectResult.
    "vitest/expect-expect": ["error", { assertFunctionNames: ["expect", "expect*", "**.expect*"] }],
    "no-unused-vars": "error",
    eqeqeq: "error",
    "preserve-caught-error": "error",
    "no-eval": "error",
    "import/no-self-import": "error",
    "react/exhaustive-deps": "error",
    "typescript/await-thenable": "error",
    "typescript/consistent-type-imports": ["error", { disallowTypeAnnotations: false }],
    "typescript/no-array-delete": "error",
    "typescript/no-confusing-non-null-assertion": "error",
    "typescript/no-this-alias": "error",
    "typescript/no-non-null-asserted-optional-chain": "error",
    "typescript/no-duplicate-type-constituents": "error",
    "typescript/no-for-in-array": "error",
    "typescript/no-implied-eval": "error",
    "typescript/no-import-type-side-effects": "error",
    "typescript/no-meaningless-void-operator": "error",
    "typescript/no-misused-promises": "error",
    "typescript/no-misused-spread": "error",
    "typescript/no-redundant-type-constituents": "error",
    "typescript/no-unnecessary-type-assertion": "error",
    "typescript/no-unsafe-unary-minus": "error",
    "typescript/no-useless-default-assignment": "error",
    "typescript/only-throw-error": "error",
    "typescript/prefer-string-starts-ends-with": "error",
    "typescript/require-array-sort-compare": "error",
    "typescript/restrict-template-expressions": "error",
    "typescript/return-await": ["error", "error-handling-correctness-only"],
    "typescript/switch-exhaustiveness-check": [
      "error",
      { allowDefaultCaseForExhaustiveSwitch: true, considerDefaultExhaustiveForUnions: true },
    ],
    "typescript/use-unknown-in-catch-callback-variable": "error",
    "unicorn/prefer-set-has": "error",
    "typescript/no-base-to-string": "error",
    "typescript/no-floating-promises": ["error", { ignoreVoid: false }],
    "typescript/unbound-method": "off",
    "genomebrowser/no-own-source-mock": "error",
    "genomebrowser/store-hook-name": "error",
    "genomebrowser/no-dynamic-in": "error",
    "genomebrowser/require-disable-reason": "error",
    "genomebrowser/no-public-secret-env": "error",
    "genomebrowser/no-deprecated-mui-props": "error",
  },
  overrides: [
    ...libraries.map(libraryOverride),
    {
      files: ["packages/*/test/**", "apps/*/test/**", "**/*.test.*", "**/*.spec.*"],
      rules: {
        // Test harness components hand a hook's result to the test through an outer variable.
        "react/globals": "off",
        "genomebrowser/no-arbitrary-snapshots": "error",
        "no-restricted-imports": ["error", { patterns: [testImportRestriction] }],
      },
    },
  ],
  options: {
    reportUnusedDisableDirectives: "error",
    typeAware: true,
  },
} satisfies OxlintConfig;
