# Writing package documentation

Consumer docs live in `packages/*/docs/` and ship inside each npm package. Packaging, package-local links, allowed hosts, and export-index coverage are enforced by `pnpm lint:deps`, `pnpm lint:docs`, `pnpm lint:hosts`, and `pnpm lint:doc-exports`.

## Structure and coverage

- Match the existing folder layout in `packages/<pkg>/docs/` (`01-gettingStarted/`, `02-guides/`, `03-reference/`, `04-troubleshooting.md`); do not reorganize unrelated pages during a focused edit.
- Give each topic one canonical home and link to reference pages instead of duplicating prop tables. Every public export (functions, hooks, components, types, subpath exports, CLI commands, schemas) belongs in `docs/03-reference/README.md` and on one canonical reference page covering its full public contract:
  - **Functions & hooks:** signature, inputs, defaults, validation/errors, return value, required context, and lifetime.
  - **Stores:** initialization options, public state, actions, and mutation return values.
  - **Track modules:** creation, configuration, display modes, source requirements, interactions, and supporting types.
  - **Standalone components:** short purpose statement, minimal runnable `## Usage` example (public imports only), `## API` table (`| Prop | Type | Default | Description |`, escaping `|` in unions), and verified `## Accessibility` / `## Notes` sections when applicable.

## Accuracy and examples

- Describe current behavior directly (no "previously" or "now supports" history notes; update outdated prose in place). Verify defaults, callbacks, errors, and accessibility against source or tests.
- In React examples, select displayed state and actions at the top level through the bound store hook (e.g., `useBrowserStore((s) => ...)`) rather than calling `getState()` to render displayed state; reserve `getState()` for non-React callbacks or deliberate event-time snapshots.
- Follow terms in [glossary](../glossary.md) (`region` / `locus` rather than "interval" outside API names).
