# Writing package documentation

Consumer docs live in `packages/*/docs/` and ship inside each npm package. Packaging, package-local links, allowed hosts, and export-index coverage are enforced by `pnpm lint:deps`, `pnpm lint:docs`, `pnpm lint:hosts`, and `pnpm lint:doc-exports`.

## Structure and coverage

- Match the existing folder layout in `packages/<pkg>/docs/` (`01-gettingStarted/`, `02-guides/`, `03-reference/`, `04-troubleshooting.md`); do not reorganize unrelated pages during a focused edit. Keep `README.md` indexes unnumbered, use two-digit prefixes for ordered chapters/areas (`01-...`), and name topic files `camelCase` (`browserStore.md`) and standalone component pages `PascalCase` (`ControlToolbar.md`).
- Core's `01-gettingStarted/` owns the main 4-milestone integration tutorial: (1) render a first browser, (2) add and configure tracks, (3) navigate and select, (4) use track collections. Keep starter and existing-app entry points aligned.
- In the **Public export index**, put each public name in backticks in the **Exports** column. A table without an **Import** column covers the package root. For subpaths, use an **Import** column as in the [tracks index](../../packages/tracks/docs/03-reference/README.md#public-export-index). List a name under each path that exports it.
- Give each topic one canonical home and link to reference pages instead of duplicating prop tables. Every public export (functions, hooks, components, types, subpath exports, CLI commands, schemas) belongs in `docs/03-reference/README.md` and on one canonical reference page covering its full public contract:
  - **Functions & hooks:** signature, inputs, defaults, validation/errors, return value, required context, and lifetime.
  - **Stores:** initialization options, public state, actions, and mutation return values.
  - **Track modules:** creation, configuration, display modes, source requirements, interactions, and supporting types.
  - **Standalone components:** short purpose statement, minimal runnable `## Usage` example (public imports only), `## API` table (`| Prop | Type | Default | Description |`, escaping `|` in unions), and verified `## Accessibility` / `## Notes` sections when applicable.

## Accuracy, examples, and style

- Describe current behavior directly (no "previously" or "now supports" history notes; update outdated prose in place) and never present proposals as shipped behavior. Verify defaults, callbacks, errors, accessibility, and install/starter release channels against source or tests.
- In React examples, select displayed state and actions at the top level through the bound store hook (e.g., `useBrowserStore((s) => ...)`) rather than calling `getState()` to render displayed state; reserve `getState()` for non-React callbacks or deliberate event-time snapshots.
- Follow terms in [glossary](../glossary.md) (`region` / `locus` rather than "interval" outside API names). Use a direct manual voice ("Create a browser store..."), plain phrasing, and sentence-case headings.
