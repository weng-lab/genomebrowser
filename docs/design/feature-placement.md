# Where features belong

Choose ownership by the responsibility introduced and which tracks or apps can use it. [Architecture](architecture.md) and [ADR 0001](../adr/0001-embeddable-package-boundaries.md) state the package split; [ADR 0009](../adr/0009-web-app-six-layer-boundaries.md) covers the web app layers.

## Core

Core provides capabilities tracks can participate in without the browser knowing their data sources or meaning (for example interaction). One track can reveal a general need; the test is whether the capability makes sense for other tracks without carrying that track's special cases. Prefer existing public APIs before growing core.

Hooks such as `useGenomeBrowser` expose hosting-browser capabilities. A hook is an access mechanism, not a complete feature design: identify the browser responsibility first.

### Track sets

Core owns membership, ordering, effective visibility, and the default parent settings for a track set. Track modules retain their own settings and rendering. This one-level prototype does not settle nesting, signal overlays, or inherited settings. BulkBed remains a multi-dataset visualization, not the runtime group owner.

## Tracks, reader, UI

Track modules own fetching, rendering, and track-specific presentation. Serializable config customizes an instance; replacing fetch/render/settings usually means a distinct module (possibly reusing an implementation).

Reader retrieves genomic data by region. Caching supports file access; it is not a general cache framework. Broader caching belongs in reader only when a concrete need warrants it ([architecture](architecture.md)).

UI (`@weng-lab/genomebrowser-ui`) is built as composable primitives first, with larger components composed from them (for example, `NavigationButton` and `RegionControls` under `ControlToolbar`, or `HighlightForm` under `HighlightDialog`). Embedding apps (SCREEN, PsychSCREEN, Factorbook, and similar) can use the primitives directly or compose them to fit their own chrome instead of being stuck with monolithic widgets. The web app may use UI components but is not required to; do not move product-only widgets into UI.

## Web app

Put product pages and workflows in `apps/web`. It is organized into six layers:

- `platform/`: domain-agnostic infrastructure (`commands.ts`, `color.ts`, `parseJson.ts`, and `platform/server/` for database, Redis, deployment, and HTTP helpers). Must not import `features/`, `shared/`, `app/`, `server.ts`, or `agent/`.
- `shared/`: `shared/ui/` holds the theme and presentational components that the workspace and features both build on; `shared/workspace/` holds the frame shell free of domain imports and browser state. Must not import `features/`, `platform/`, `app/`, `server.ts`, `agent/`, or server code.
- `features/`: vertical product slices owning UI, client state, isomorphic `commands/`, and `server/` modules. Must not import `app/`, `server.ts`, or `agent/`.
- `app/`: thin Next.js routes, API handlers, and workspace wiring under `app/(workspace)/` (`WorkspaceProviders`, `navigation`, `WorkspaceAccountControls`, and page compositions such as `settings/page.tsx`).
- `server.ts`: process-level server wiring (database pool, Redis bus and command relay, MCP endpoint, and per-feature server services) imported by `app/api/**`.
- `agent/`: Eve agent definitions running in Nitro outside Next.js (must not import `server-only`, `app/`, `server.ts`, database/Drizzle, or React/UI modules; reaches Redis intentionally only through `platform/server/accessRedis.ts` via narrow Eve-shared server modules).

Cross-feature imports under `features/` are default-deny and enforced by `allowedFeatureDeps` in `apps/web/lint/rules/import-boundaries.mjs` (`sessions -> browser, account`; `mcp -> sessions, account`; `agent -> mcp, sessions, account`; all other features default to none). When two features need to coordinate, prefer passing 1–2 narrow callbacks from `app/(workspace)/` (as `WorkspaceAccountControls` wires `session.close` into `AccountControls`, and `WorkspaceProviders` wires the browser command runner into `RemoteControlProvider`). Only add an explicit one-way edge to `allowedFeatureDeps` when a feature genuinely owns a deeper domain dependency on another feature and the graph remains acyclic.

Each agent command is one isomorphic definition in its owning feature's `commands/` folder (`features/browser/commands/`, `features/mcp/commands/`), assembled in `apps/web/server.ts` so the MCP endpoint in `features/mcp/` publishes it as a tool. State commands run on the server through the session service in `features/sessions/server/`; browser commands run in the tab ([ADR 0008](../adr/0008-server-authoritative-live-sessions.md)). Browser command delivery between server instances and tabs lives in `features/mcp/server/` ([ADR 0007](../adr/0007-app-owned-mcp-redis-relay.md)).

For a new app component, the first of these that applies decides where it goes:

1. It only restyles an MUI component everywhere: a theme override in `shared/ui/theme.ts`, not a component.
2. Other embedding sites, such as SCREEN, would want it: `@weng-lab/genomebrowser-ui`, styled only from the host's theme.
3. It is part of the frame's layout (panels, title rows, the header): `shared/workspace/`.
4. A second screen or feature uses it: `shared/ui/` with plain props (no session, store, route, or server imports). If it needs app state, split out the shared visual piece into `shared/ui/` and keep a small wrapper in `features/<feature>/components/` to wire it up, as `StatusTag` and `SaveStatus` do.
5. Otherwise: `features/<feature>/components/`. It stays there until a second screen needs it.

Name `shared/ui/` components for how they look, not the feature that first used them, and give each a section in the design gallery (`apps/web/design/Gallery.tsx`).

Import and cycle rules are enforced by `.oxlintrc.json`, `apps/web/.oxlintrc.json`, `lint/policy.test.mjs`, and `apps/web/lint/policy.test.mjs`. When changing a boundary, update the lint rule and fixtures together. Behavioral invariants belong in schemas, runtime checks, and tests, not new prose rules.
