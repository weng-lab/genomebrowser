# Where features belong

Choose ownership by the responsibility introduced and which tracks or apps can use it. See [architecture](architecture.md), [ADR 0001](../adr/0001-embeddable-package-boundaries.md), and [ADR 0009](../adr/0009-web-app-six-layer-boundaries.md).

## Packages

- **Core (`packages/core`):** Capabilities tracks participate in without the browser knowing their data sources or meaning (e.g., interaction, track-set membership/ordering/visibility/default parent settings). Prefer existing public APIs before growing core; identify the browser responsibility before adding a hook.
- **Tracks (`packages/tracks`):** Fetching, rendering, and track-specific presentation/settings. Serializable config customizes an instance; replacing fetch/render/settings usually means a distinct module. BulkBed stays a multi-dataset visualization, not a runtime track-set owner.
- **Reader (`packages/reader`):** Region-based genomic file reading. Caching supports file access only; keep broader caching out unless a concrete need warrants it.
- **UI (`packages/ui`):** Build composable primitives first, then compose larger controls from them (e.g., `NavigationButton` and `RegionControls` under `ControlToolbar`, `HighlightForm` under `HighlightDialog`). Embedding sites (SCREEN, PsychSCREEN, Factorbook) should be able to compose primitives in their own chrome. Do not move web-app-only widgets into UI.

## Web app (`apps/web`)

Layer and cross-feature import boundaries are enforced by `apps/web/lint/rules/import-boundaries.mjs` (`web/import-boundaries`, `allowedFeatureDeps`) and tested in `apps/web/lint/policy.test.mjs`.

- **Cross-feature coordination:** Prefer passing 1–2 narrow callbacks from `app/(workspace)/` (as `WorkspaceAccountControls` wires `session.close` into `AccountControls`). Ask the user before adding a new one-way edge to `allowedFeatureDeps`.
- **Agent commands** belong in the owning feature's `commands/` folder. Register them in [browserCommands](../../apps/web/features/browser/commands/index.ts), [controlCommands](../../apps/web/features/mcp/commands/index.ts), or [collectionCommands](../../apps/web/features/collections/commands/index.ts). The [server](../../apps/web/server.ts) and tab runners share these lists.
  - For changes to saved state, follow [setRegion](../../apps/web/features/browser/commands/setRegion.ts) and [ADR 0008](../adr/0008-server-authoritative-live-sessions.md). Use core's [`/genome`](../../packages/core/docs/03-reference/README.md#server-side-genome-helpers) or `/track-order` imports to share browser rules without loading React.
  - For reads of the account's data outside the session, such as collections, follow [findCollectionTracks](../../apps/web/features/collections/commands/findCollectionTracks.ts): an account command runs on what `server.ts` builds for the call, so the MCP feature imports no other feature. To change the session with what it reads, such as adding collection tracks, give a state command a `read` step, as [addCollectionTracks](../../apps/web/features/collections/commands/addCollectionTracks.ts) does: it reads once, then `run` changes the snapshot, on the server with or without a tab.
  - For operations that need an open tab, follow [exportImage](../../apps/web/features/browser/commands/exportImage.ts) and [ADR 0007](../adr/0007-app-owned-mcp-redis-relay.md). Every kind of command must stay [isomorphic](../adr/0009-web-app-six-layer-boundaries.md).
- **New app components** (first match wins; see [design system](design-system.md)):
  1. Global MUI restyle → theme override in `shared/ui/theme.ts`.
  2. Useful to external embedding sites → `@weng-lab/genomebrowser-ui` (styled from host theme only).
  3. Frame layout shell (panels, title rows, header) → `shared/workspace/`.
  4. A basic UI primitive (buttons, inputs, dialogs, menus, alerts, status) from its first use, or a composition reused by ≥2 screens or features, with plain props (no session/store/route/server imports) → `shared/ui/`, named for what it looks like or does rather than its first feature, with a sibling `*.stories.tsx` for Storybook (`pnpm web storybook`); keep any stateful wrapper in `features/<feature>/components/`.
  5. Otherwise → `features/<feature>/components/`.
