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

Give docs, copy and the design gallery a quick pass. Check that docs describe behavior the code actually supports.

## Reviewing tests

Use the [testing guide](docs/contributing/testing.md) to trace the promised outcome from input to assertion. Name a real break the test would miss, or a harmless refactor that would make it fail. Flag a fake workspace in jsdom, a mocked first-party call that supplies the answer, or a check that repeats a constant or style. Point to the smallest useful replacement or the existing coverage that makes deletion safe.

For bug fixes look for a brief account of the failure on unfixed code and the result after the fix. Flag a missing reproduction or a test that passes with the bug intact. Accept concrete visual evidence for a visual-only defect and a stated reason when a new automated test adds no signal. A test count alone says little.

## Worth reporting

- Unbounded in-flight work or stored metadata from external input.
- Cancel, stop, or close paths that leave work running, or late responses overwriting newer state.
- Parsing that silently accepts malformed input instead of rejecting it.
- Keyboard and focus regressions, or state updates during render.
- Missing effect cleanup (listeners, timers, observers), unstable store selectors returning fresh objects, or prop-to-state synchronization issues.
- Server routes forwarding client input with server credentials.
- Shared config or lint policy widened beyond the PR's goal.
- Code duplicating helpers already in `shared/` or sibling tracks/features, especially after merging `main` into a parallel branch.

## Reporting findings

- Cite a specific file and line as evidence for every finding. Read the implementation and callers instead of guessing from symbol or file names.
- Start the review summary with a finding count (for example, `1 blocking, 2 non-blocking`) and state plainly when there is nothing to fix.
- Flag the whole class of bug when a pattern repeats across the diff—listing every affected site—so the author or agent can fix all instances in one round.
- Check existing review threads before commenting and do not repeat findings that are already posted (or resolved, unless new evidence contradicts them).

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

People focus on what the review agent can't judge: whether the change is worth building, architecture/public API others will depend on, and the **Evidence** (screenshots, video, or before/after measurements) and **Risk** sections.

## Maintaining this guide

- Add a rule here only after the same comment comes up on two PRs; changes take effect after merge.
- Keep this file for judgment calls. Promote recurring, mechanically checkable items in **Worth reporting** (such as state updates during render or widened lint/config policy) into lint rules or CI checks, then remove the prose rule.
- Pair high-risk paths such as `.github/workflows/` and server/credential code with [.github/CODEOWNERS](.github/CODEOWNERS) and branch protection rather than relying on prose alone.
- Audit separately that reviewers actually follow `REVIEW.md` (for example, via [previewing automated reviews](docs/contributing/verify.md#previewing-automated-reviews)). Periodically test whether older rules and pitfalls still catch real bugs, and prune any that no longer earn their keep.
