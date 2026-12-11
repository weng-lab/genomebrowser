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
  plugins: ["unicorn", "typescript", "oxc", "react", "jsx-a11y", "vitest", "import", "promise"],
  jsPlugins: [import.meta.resolve("./lint/oxlint-plugin.mjs")],
  // Category defaults are off and every rule is listed as an error or turned off, so an
  // Oxlint upgrade cannot turn on rules or report warnings that never fail CI.
  categories: { correctness: "off" },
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
    // Function members are properties (see method-signature-style), so a method passed as a
    // callback is one that really depends on `this`.
    "typescript/unbound-method": "error",
    "genomebrowser/no-own-source-mock": "error",
    "genomebrowser/store-hook-name": "error",
    "genomebrowser/no-dynamic-in": "error",
    "genomebrowser/require-disable-reason": "error",
    "genomebrowser/no-public-secret-env": "error",
    "genomebrowser/no-deprecated-mui-props": "error",

    // Rules adopted from @cloudflare/oxlint-config.
    "typescript/no-explicit-any": "error",
    "no-useless-assignment": "error",
    "typescript/ban-ts-comment": "error",
    "typescript/no-unsafe-function-type": "error",
    "typescript/no-non-null-asserted-nullish-coalescing": "error",
    "no-fallthrough": "error",
    "array-callback-return": "error",
    "no-self-compare": "error",
    "prefer-promise-reject-errors": "error",
    "promise/no-multiple-resolved": "error",
    "promise/no-return-in-finally": "error",
    "oxc/no-accumulating-spread": "error",
    "oxc/bad-bitwise-operator": "error",
    "oxc/misrefactored-assign-op": "error",
    "unicorn/no-array-fill-with-reference-type": "error",
    "react/jsx-no-target-blank": "error",
    "react/jsx-no-script-url": "error",
    // Every block gets braces, so adding a line to an if body cannot fall outside it.
    curly: "error",
    // Type imports are whole `import type` statements, never inline `type` specifiers.
    "import/consistent-type-specifier-style": ["error", "prefer-top-level"],
    // Genomic coordinates read as 248_956_422, not 248956422. Hex constants such as file-format
    // magic numbers stay whole so they match their specs and stay searchable; hex that already
    // has separators groups 16-bit words.
    "unicorn/numeric-separators-style": [
      "error",
      {
        hexadecimal: { onlyIfContainsSeparator: true, groupLength: 4 },
        binary: { onlyIfContainsSeparator: true },
      },
    ],
    // Arrays are written T[] and readonly T[], the form the code already uses almost everywhere,
    // including for unions and object types.
    "typescript/array-type": ["error", { default: "array" }],
    // Interface members that are functions are written as properties, `load: () => void`.
    // Their parameters are then checked strictly instead of bivariantly, and zustand actions,
    // which are closures, are not mistaken for methods that need `this`.
    "typescript/method-signature-style": ["error", "property"],
    // Caught errors are named error, so catch blocks read the same everywhere, or cause where
    // error already names something in scope, such as a component's error state.
    "unicorn/catch-error-name": ["error", { ignore: ["^cause$"] }],
    // replaceAll says it replaces every match; a global regex hides that in a flag.
    "unicorn/prefer-string-replace-all": "error",
    // Index from the end with .at(-1) instead of length arithmetic.
    "unicorn/prefer-at": "error",
    // Use Number.isNaN and friends; the global versions coerce their argument first.
    "unicorn/prefer-number-properties": "error",
    // Strings full of backslashes are written String.raw so they read as they match.
    "unicorn/prefer-string-raw": "error",
    // Use import.meta.dirname and import.meta.filename instead of rebuilding them from the URL.
    "unicorn/prefer-import-meta-properties": "error",
    // Pass String, Number, or Boolean directly instead of wrapping them in an arrow.
    "unicorn/prefer-native-coercion-functions": "error",
    // Off: every JSON.parse(JSON.stringify(x)) here models what storage sees, dropping keys cleared
    // to undefined, rather than cloning; structuredClone would keep them.
    "unicorn/prefer-structured-clone": "off",
    // Use append, which takes several nodes and strings, instead of appendChild.
    "unicorn/prefer-dom-node-append": "error",
    // A button without a type submits its form; every button states its type.
    "react/button-has-type": "error",
    // ES modules await at the top level instead of wrapping the entry point in a promise chain.
    "unicorn/prefer-top-level-await": "error",
    // console.error and console.warn report failures; console.log, info, and debug are leftovers,
    // except in CLIs and scripts, which print their output (see overrides).
    "no-console": ["error", { allow: ["error", "warn"] }],
    // Functions that use nothing from their enclosing function move to module scope, where they are
    // created once and can be tested alone.
    "unicorn/consistent-function-scoping": "error",
    // An any value is narrowed before it reaches a typed boundary, instead of spreading.
    "typescript/no-unsafe-argument": "error",
    "typescript/no-unsafe-assignment": "error",
    "typescript/no-unsafe-call": "error",
    "typescript/no-unsafe-member-access": "error",
    "typescript/no-unsafe-return": "error",
    // Values the state guarantees go through existing(map, key) or defined(value), which throw
    // if the guarantee breaks, instead of a ! that lets undefined through.
    "typescript/no-non-null-assertion": "error",

    // Correctness rules Oxlint turned on by default, as warnings.
    "constructor-super": "error",
    "for-direction": "error",
    "getter-return": "error",
    "no-caller": "error",
    "no-class-assign": "error",
    "no-compare-neg-zero": "error",
    "no-cond-assign": "error",
    "no-constant-binary-expression": "error",
    "no-const-assign": "error",
    "no-control-regex": "error",
    "no-delete-var": "error",
    "no-dupe-class-members": "error",
    "no-dupe-else-if": "error",
    "no-dupe-keys": "error",
    "no-duplicate-case": "error",
    "no-empty-character-class": "error",
    "no-empty-pattern": "error",
    "no-empty-static-block": "error",
    "no-ex-assign": "error",
    "no-extra-boolean-cast": "error",
    "no-func-assign": "error",
    "no-global-assign": "error",
    "no-import-assign": "error",
    "no-invalid-regexp": "error",
    "no-irregular-whitespace": "error",
    "no-iterator": "error",
    "no-loss-of-precision": "error",
    "no-misleading-character-class": "error",
    "no-new-native-nonconstructor": "error",
    "no-nonoctal-decimal-escape": "error",
    "no-obj-calls": "error",
    "no-self-assign": "error",
    "no-setter-return": "error",
    "no-shadow-restricted-names": "error",
    "no-sparse-arrays": "error",
    "no-this-before-super": "error",
    "no-unassigned-vars": "error",
    "no-unreachable": "error",
    "no-unsafe-negation": "error",
    "no-unsafe-optional-chaining": "error",
    "no-unused-expressions": "error",
    "no-unused-labels": "error",
    "no-unused-private-class-members": "error",
    "no-useless-backreference": "error",
    "no-useless-catch": "error",
    "no-useless-rename": "error",
    "no-with": "error",
    "require-yield": "error",
    "use-isnan": "error",
    "valid-typeof": "error",
    "import/default": "error",
    "import/namespace": "error",
    "jsx-a11y/anchor-has-content": "error",
    "jsx-a11y/anchor-is-valid": "error",
    "jsx-a11y/aria-activedescendant-has-tabindex": "error",
    "jsx-a11y/aria-unsupported-elements": "error",
    "jsx-a11y/autocomplete-valid": "error",
    "jsx-a11y/click-events-have-key-events": "error",
    "jsx-a11y/control-has-associated-label": "error",
    "jsx-a11y/heading-has-content": "error",
    "jsx-a11y/html-has-lang": "error",
    "jsx-a11y/iframe-has-title": "error",
    "jsx-a11y/img-redundant-alt": "error",
    "jsx-a11y/interactive-supports-focus": "error",
    "jsx-a11y/label-has-associated-control": "error",
    "jsx-a11y/lang": "error",
    "jsx-a11y/media-has-caption": "error",
    "jsx-a11y/mouse-events-have-key-events": "error",
    "jsx-a11y/no-access-key": "error",
    "jsx-a11y/no-aria-hidden-on-focusable": "error",
    "jsx-a11y/no-distracting-elements": "error",
    "jsx-a11y/no-interactive-element-to-noninteractive-role": "error",
    "jsx-a11y/no-noninteractive-element-interactions": "error",
    "jsx-a11y/no-noninteractive-element-to-interactive-role": "error",
    "jsx-a11y/no-noninteractive-tabindex": "error",
    "jsx-a11y/no-redundant-roles": "error",
    "jsx-a11y/no-static-element-interactions": "error",
    "jsx-a11y/role-supports-aria-props": "error",
    "jsx-a11y/scope": "error",
    "oxc/bad-array-method-on-arguments": "error",
    "oxc/bad-char-at-comparison": "error",
    "oxc/bad-comparison-sequence": "error",
    "oxc/bad-match-all-arg": "error",
    "oxc/bad-min-max-func": "error",
    "oxc/bad-object-literal-comparison": "error",
    "oxc/bad-replace-all-arg": "error",
    "oxc/const-comparisons": "error",
    "oxc/double-comparisons": "error",
    "oxc/erasing-op": "error",
    "oxc/missing-throw": "error",
    "oxc/number-arg-out-of-range": "error",
    "oxc/only-used-in-recursion": "error",
    "oxc/uninvoked-array-callback": "error",
    "react/forward-ref-uses-ref": "error",
    "react/incompatible-library": "error",
    "react/jsx-no-undef": "error",
    "react/jsx-props-no-spread-multi": "error",
    "react/no-children-prop": "error",
    "react/no-danger-with-children": "error",
    "react/no-did-update-set-state": "error",
    "react/no-direct-mutation-state": "error",
    "react/no-find-dom-node": "error",
    "react/no-is-mounted": "error",
    "react/no-render-return-value": "error",
    "react/no-string-refs": "error",
    "react/no-this-in-sfc": "error",
    "react/no-unsafe": "error",
    "react/no-will-update-set-state": "error",
    "react/preserve-manual-memoization": "error",
    "react/purity": "error",
    "react/set-state-in-render": "error",
    "react/static-components": "error",
    "react/use-memo": "error",
    "react/void-dom-elements-no-children": "error",
    "react/void-use-memo": "error",
    "typescript/no-duplicate-enum-values": "error",
    "typescript/no-extra-non-null-assertion": "error",
    "typescript/no-misused-new": "error",
    "typescript/no-unnecessary-parameter-property-assignment": "error",
    "typescript/no-unsafe-declaration-merging": "error",
    "typescript/no-useless-empty-export": "error",
    "typescript/no-wrapper-object-types": "error",
    "typescript/prefer-as-const": "error",
    "typescript/prefer-namespace-keyword": "error",
    "typescript/triple-slash-reference": "error",
    "unicorn/no-await-in-promise-methods": "error",
    "unicorn/no-empty-file": "error",
    "unicorn/no-invalid-fetch-options": "error",
    "unicorn/no-invalid-remove-event-listener": "error",
    "unicorn/no-single-promise-in-promise-methods": "error",
    "unicorn/no-thenable": "error",
    "unicorn/no-unnecessary-await": "error",
    "unicorn/no-useless-fallback-in-spread": "error",
    "unicorn/no-useless-length-check": "error",
    "unicorn/no-useless-spread": "error",
    "unicorn/prefer-set-size": "error",
    "unicorn/prefer-string-starts-ends-with": "error",
    "vitest/hoisted-apis-on-top": "error",
    "vitest/no-conditional-tests": "error",
    "vitest/no-disabled-tests": "error",
    "vitest/prefer-snapshot-hint": "error",
    "vitest/require-awaited-expect-poll": "error",
    "vitest/require-local-test-context-for-concurrent-snapshots": "error",
    "vitest/valid-describe-callback": "error",
    "vitest/valid-expect-in-promise": "error",
    "vitest/valid-title": "error",
    "vitest/warn-todo": "error",
  },
  overrides: [
    ...libraries.map(libraryOverride),
    {
      // JavaScript files have no types to narrow, so every value is any.
      files: ["**/*.{js,jsx,mjs,cjs}"],
      rules: {
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
      },
    },
    {
      // Command-line tools and build scripts print their results.
      files: [
        "packages/core/src/cli.ts",
        "packages/create/src/**",
        "**/scripts/**",
        "**/*.e2e.mjs",
      ],
      rules: { "no-console": "off" },
    },
    {
      files: ["packages/*/test/**", "apps/*/test/**", "**/*.test.*", "**/*.spec.*"],
      rules: {
        // Test harness components hand a hook's result to the test through an outer variable.
        "react/globals": "off",
        // Tests cast module components to render them with hand-built props.
        "typescript/no-explicit-any": "off",
        // Vitest's matchers (expect.objectContaining, expect.any), mock.calls, and JSON.parse return
        // any; tests read them directly, and a wrong shape fails the assertion.
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
        "typescript/no-non-null-assertion": "off",
        // A helper defined inside a test stays next to the only test that uses it.
        "unicorn/consistent-function-scoping": "off",
        // Tests take DOM prototype members, such as the input value setter, and call them
        // with an explicit receiver to drive controlled inputs.
        "typescript/unbound-method": "off",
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
