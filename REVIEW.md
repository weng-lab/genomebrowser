# Reviewing pull requests

Post a finding only if the author would be glad to hear it before merging.

## Read first

- The PR's **Summary**, **Evidence**, and **Risk** sections (what changed, proof it works, and what could break or wasn't verified).
- Relevant standards for touched areas: [code standards](docs/design/code-standards.md), [architecture](docs/design/architecture.md), [feature placement](docs/design/feature-placement.md), and [ADRs](docs/adr/README.md).

## High-cost areas

- Public exports, props, and bundled docs in `packages/*` (shipped to npm).
- Saved sessions and live sync (`apps/web/features/sessions/`) and migrations (`apps/web/drizzle/`) — older saved sessions must still load.
- Server routes, credentials, and agent/MCP endpoints (`apps/web/app/api/`, `apps/web/features/*/server/`).
- Workflows in `.github/workflows/`.

Give docs, copy, tests, and the design gallery a quick pass; for docs, the main failure is claiming behavior the code doesn't do.

## Worth reporting

- Unbounded in-flight work or stored metadata from external input.
- Cancel, stop, or close paths that leave work running, or late responses overwriting newer state.
- Parsing that silently accepts malformed input instead of rejecting it.
- Keyboard and focus regressions, or state updates during render.
- Missing effect cleanup (listeners, timers, observers), unstable store selectors returning fresh objects, or prop-to-state synchronization issues.
- Server routes forwarding client input with server credentials.
- Shared config or lint policy widened beyond the PR's goal.
- Code duplicating helpers already in `shared/` or sibling tracks/features, especially after merging `main` into a parallel branch.

## Skip

- Gaps named in **Risk** or tracked in a follow-up issue.
- Anything `pnpm verify` checks.
- Generated files (`pnpm-lock.yaml`, `apps/web/drizzle/meta/`, `apps/web/public/templates/*.xlsx`); review the migration SQL and `apps/web/scripts/trackTemplates.py` instead.
- More than three **Non-blocking** findings.

## Known pitfalls (verify before reporting)

- MUI dialogs unmount content only after the exit transition finishes, so a form can still run during fade-out.
- Check what `@weng-lab/ui-components` sends in its locked `pnpm-lock.yaml` version (`dist` code) before reporting a request shape mismatch.
- `inert` covers a `<dialog open>` rendered in place; only `showModal()` escapes an inert ancestor.

## What people review

People focus on what the review agent can't judge: whether the change is worth building, architecture/public API others will depend on, and the **Evidence** (screenshots, video, or before/after measurements) and **Risk** sections. Add a rule here only after the same comment comes up on two PRs; changes take effect after merge.
