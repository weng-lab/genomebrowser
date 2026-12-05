# Reviewing pull requests

What is worth a review comment in genomebrowser. Authors here act on every comment, so each finding costs a round of work.

## Read first

- The PR body's **Risk** section, where authors name what could break and what they didn't verify.
- The standards for the areas the PR touches: [code standards](docs/design/code-standards.md), [architecture](docs/design/architecture.md), [feature placement](docs/design/feature-placement.md), and [ADRs](docs/adr/README.md).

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

## Known pitfalls

Reviews here have been wrong about these. Check them before reporting:

- MUI dialogs unmount their content only after the exit transition finishes, so a form can still run during the fade-out.
- Check what `@weng-lab/ui-components` sends in the version in `pnpm-lock.yaml`, by reading its `dist` code, before reporting a request shape mismatch.
- `inert` covers a `<dialog open>` rendered in place. Only a dialog opened with `showModal()` escapes an inert ancestor.
