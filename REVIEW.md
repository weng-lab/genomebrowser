# Reviewing pull requests

Review here exists so the team can ship features fast without breaking what people rely on. Authors act on every comment, so each finding costs a round of work. Post a finding only if the author would be glad to hear it before merging.

## Read first

- The PR body's **Summary**, **Evidence**, and **Risk** sections, where authors show the outcome and name what could break or wasn't verified.
- The standards for the areas the PR touches: [code standards](docs/design/code-standards.md), [architecture](docs/design/architecture.md), [feature placement](docs/design/feature-placement.md), and [ADRs](docs/adr/README.md).

## Match the effort to the cost of a miss

Look hard where a missed bug is expensive:

- Exports, props, and documented behavior of `packages/*`. They ship to npm, and other sites embed them.
- Saved sessions and live sync in `apps/web/features/sessions/` and migrations in `apps/web/drizzle/`. Sessions saved before the change must still load.
- Server routes, credentials, and the agent and MCP endpoints in `apps/web/app/api/` and `apps/web/features/*/server/`.
- Workflows in `.github/workflows/`.

Give docs, copy, tests, and the design gallery a quick pass. For docs, the only failure is that they say something the code doesn't do.

## Worth reporting

These have been worth a comment here:

- Unbounded work from outside input, such as a request body read in full before its size is checked, or no cap on in-flight commands or stored metadata.
- Cancel, stop, and close paths that leave work running, and late responses that overwrite newer state.
- User-supplied keys used as object properties, such as `constructor`, `toString`, or `__proto__` in track metadata.
- Parsing that silently accepts malformed input instead of rejecting it, such as misplaced commas in a position.
- Imports that break the dependency direction in [feature placement](docs/design/feature-placement.md).
- Keyboard and focus regressions in UI.
- State updates during render, and global listeners added per track where one per browser would do.
- Server routes that forward client input with server credentials.
- Shared config or lint policy widened beyond the PR's goal.

## Not worth reporting

- Gaps the PR names in **Risk** or tracks in a follow-up issue.
- Wording or consistency in proposals and planning docs, unless it would lead someone to build the wrong thing.
- Anything `pnpm verify` or `pnpm run doctor` already checks.
- Generated files: `pnpm-lock.yaml`, `apps/web/drizzle/meta/`, and the `.xlsx` files under `apps/web/public/templates/`. Review the migration SQL and `apps/web/scripts/trackTemplates.py` instead.
- More than three **Non-blocking** findings. Keep the three that would save the author the most trouble.

## Known pitfalls

Reviews here have been wrong about these. Check them before reporting:

- MUI dialogs unmount their content only after the exit transition finishes, so a form can still run during the fade-out.
- Check what `@weng-lab/ui-components` sends in the version in `pnpm-lock.yaml`, by reading its `dist` code, before reporting a request shape mismatch.
- `inert` covers a `<dialog open>` rendered in place. Only a dialog opened with `showModal()` escapes an inert ancestor.

## What people review

The review agent reads the diff line by line. People spend their time on what it can't judge:

- Whether the change is worth building, and whether its scope is right. Raise a different direction early in the thread, not as a blocking comment on a finished PR.
- Architecture or public API that others will copy or depend on.
- The evidence: the **Evidence** section (screenshots, video, or before/after measurements) and **Risk**.

## Changing this file

Add a rule once the same comment has come up on two PRs and can be spotted from the diff. Remove rules that stop catching anything. Changes take effect after they merge, because reviewers read this file from the PR's base commit.
