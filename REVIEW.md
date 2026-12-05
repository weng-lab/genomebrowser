# Reviewing pull requests

How to review a genomebrowser PR, for people and review agents. Authors here act on every comment, so each finding costs a round of work. Post one only when it is worth that round.

## Read first

- The PR body, especially **Risk**, and the linked issue.
- The whole PR conversation, including replies to earlier review comments.
- The standards for the areas the PR touches: [code standards](docs/design/code-standards.md), [architecture](docs/design/architecture.md), [feature placement](docs/design/feature-placement.md), and [ADRs](docs/adr/README.md).

Review agents read these files from the PR's base commit, so a PR cannot change the rules it is reviewed against.

## What to report

A finding names the code, a realistic way to reach it (user steps, a caller, or an input), and what goes wrong. These have been worth reporting here:

- Unbounded work from outside input, such as a request body read in full before its size is checked, or no cap on in-flight commands or stored metadata.
- Cancel, stop, and close paths that leave work running, and late responses that overwrite newer state.
- User-supplied keys used as object properties, such as `constructor`, `toString`, or `__proto__` in metadata.
- Parsing that silently accepts malformed input instead of rejecting it.
- Imports that break the dependency direction in [feature placement](docs/design/feature-placement.md).
- Keyboard and focus regressions in UI.
- State updates during render, and global listeners added per track where one per browser would do.
- Server routes that forward client input with server credentials.
- Shared config or lint policy widened beyond the PR's goal.

## What not to report

- Behavior that already exists on `main`. A PR that adds another caller of it did not introduce it.
- Gaps the PR already names in **Risk**, in its linked issue, or as a follow-up issue.
- Decisions made in the PR thread or by a maintainer. Don't re-raise a finding the author answered unless you have new evidence.
- Problems that a later PR in the same stack removes. A PR whose base is not `main` is part of a stack; check the PRs above it.
- Timing windows that no person or real client can hit, such as milliseconds between two steps of one server request.
- Wording or consistency in proposals and planning docs, unless it would lead someone to build the wrong thing.
- Tests or assertions the PR removes and explains why.
- Future requirements, style preferences, and anything lint, types, or `pnpm verify` already catch.

## Check before posting

Most findings authors rejected here were wrong, not unwanted. Before posting one:

- Trace the full path at the PR head. Rejected findings often missed a sort, a caller, or a guard that was already there.
- Check library and browser behavior for the installed version instead of assuming it. Read `node_modules` or the lockfile. Past mistakes were about MUI's unmount timing, the request shape of the installed `@weng-lab/ui-components`, and `inert` on a non-modal `<dialog>`.
- If you can't confirm it, don't post it. Don't post a finding and retract it later.

## Blocking and non-blocking

**Blocking** means ordinary use hits it, or it breaks a documented requirement, loses or corrupts stored data, opens a security hole, or adds a concern independent of the PR's purpose (see [contributing](docs/contributing/README.md)). Everything else is **Non-blocking**. Keep those to the few you would interrupt a teammate for.

## Review rounds

- Report everything in the first review. Read the whole flow the PR changes, not only the changed lines, so the next push doesn't uncover another case in the same flow.
- On a re-review, check whether earlier findings are fixed and review only the new changes. Don't raise new findings in code that hasn't changed since the last review.
- Accept a fix that solves the problem, even if it isn't the fix you suggested.
- When there is nothing to report, say so in one line.
