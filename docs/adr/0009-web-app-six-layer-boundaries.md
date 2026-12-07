# ADR 0009: Web app six-layer boundaries

- Status: accepted
- Date: 2026-12-06
- Supersedes: ADR 0004

## Context

ADR 0004 split `apps/web` into `app/`, `features/`, `composition/`, `shared/workspace/`, and `shared/ui/`. As the app added isomorphic MCP commands, server-authoritative live sessions, and an Eve agent runtime running in Nitro outside Next.js, that five-layer split no longer matched the real boundaries:

- `composition/` blended client workspace wiring with process-level server singletons.
- Domain-agnostic infrastructure (command primitives, JSON/color helpers, PostgreSQL/Redis connectors, HTTP helpers) had no home below features without polluting `shared/`.
- Unchecked cross-feature imports allowed silent coupling across `features/`.
- Command definitions imported by both browser tabs and the MCP server needed compile-time and transitive isomorphism guarantees, and Eve Nitro modules could crash if they transitively pulled in Next.js's `"server-only"` sentinel, Drizzle/PostgreSQL drivers, or React/MUI components.

## Decision

Organize `apps/web` into six layers enforced by `tools/lint/oxlint-plugin.mjs` and `tools/lint/policy.test.mjs`:

- **`platform/`**: domain-agnostic infrastructure (`commands.ts`, `color.ts`, `parseJson.ts`, and `platform/server/` for database, Redis, deployment, and HTTP helpers). Must not import `features/`, `shared/`, `app/`, `server.ts`, or `agent/`.
- **`shared/`**: `shared/ui/` holds the theme and presentational components with plain props; `shared/workspace/` holds the frame shell free of domain imports and browser state. Must not import `features/`, `platform/`, `app/`, `server.ts`, `agent/`, or server code.
- **`features/`**: vertical product slices owning UI, client state, isomorphic `commands/`, and `server/` modules. Must not import `app/`, `server.ts`, or `agent/`. Non-server code cannot import `features/*/server/*` or `platform/server/*`.
- **`app/`**: thin Next.js routes, API handlers (`app/api/**`), and workspace wiring (`app/(workspace)/`). Non-API routes must not import `server.ts`, `agent/`, or `features/*/server/*`; API routes wire through `server.ts` and feature server modules rather than `platform/server/database`, `platform/server/redis`, `shared/ui/`, or `agent/`.
- **`server.ts`**: process-level server wiring (database pool, shared Redis bus and command relay, MCP endpoint, and per-feature server services) imported by `app/api/**` (alongside Next.js `proxy.ts` for request auth).
- **`agent/`**: Eve agent definitions running in Nitro outside Next.js. Must not import `server-only`, `app/`, `server.ts`, Drizzle/`pg`, database tables, React/MUI, feature components, or `.tsx` modules. It reaches Redis intentionally only through narrow Eve-shared server modules backed by `platform/server/accessRedis.ts`.

Cross-feature imports under `features/` are **default-deny** and governed by a strictly acyclic `allowedFeatureDeps` map (`sessions -> browser, account`; `mcp -> sessions, account`; `agent -> mcp, sessions, account`; unlisted features default to none). Prefer passing narrow callbacks from `app/(workspace)/` over adding new cross-feature edges.

Command modules under `features/*/commands/` must stay isomorphic `.ts` files: runtime imports of React, MUI, `@weng-lab/genomebrowser` (root), `@weng-lab/genomebrowser-tracks`, `@weng-lab/genomebrowser-ui`, `@weng-lab/genomic-reader`, `server-only`, UI components, server modules, or `.tsx` files are forbidden (both directly and transitively), while `import type` and non-React subpaths such as `@weng-lab/genomebrowser/track-order` remain allowed.

## Consequences

- `composition/` is retired: client workspace wiring lives in `app/(workspace)/` and process-level server wiring lives in `apps/web/server.ts`.
- Oxlint (`genomebrowser/import-boundaries`, `genomebrowser/no-unbounded-request-body`, `import/no-cycle`) and transitive import graph tests in `tools/lint/policy.test.mjs` enforce every layer, cross-feature, command isomorphism, and Eve Nitro boundary automatically.
- Adding a new cross-feature edge requires an explicit, acyclic change to `allowedFeatureDeps` and matching policy fixtures.
