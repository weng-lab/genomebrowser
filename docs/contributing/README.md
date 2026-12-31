# Contributing

## Choose how to ship

- **One PR by default.** Ship one independently reviewable change, such as a BigWig hover fix with its regression test.
- **Independent PRs.** Target `main` separately for unrelated changes or ones that can ship in either order, like a saved region fix and a new track.
- **Short stack (usually 2–3 PRs).** Stack only when dependent changes merit separate review. Base each layer on the previous branch. For example, add a BigWig reader API, then use it in the track.
- **Integration branch (rare).** Use one when a large initiative needs several contributions before it can safely land on `main`. For a new session sync protocol, merge client and server PRs there, then open one PR to `main`.

Avoid deep stacks and splitting work just to reduce the line count.

## From draft to merge

1. **Draft.** Open early if useful. Keep developing while **Verify** runs. Automated reviews wait and no human review is expected.
2. **Ready for Review.** Mark ready only when you'd merge it as is. Scope is settled, implementation is complete, required checks are green, and the [PR description](../../.github/pull_request_template.md) and [relevant evidence](verify.md#evidence) are complete and current. Normally keep later layers of a stack in draft until their dependencies land.
3. **In review.** Anyone on [`@weng-lab/devs`](../../.github/CODEOWNERS) can claim a review by reacting with 👀 on the PR description. If a ready PR goes unclaimed for one business day, request a reviewer directly. Keep unrelated changes out of the review.
4. **Changes requested.** Batch fixes, refresh affected evidence, summarize what changed, and re-request the original reviewer. Return to draft for substantial redevelopment.
5. **Approved.** Any eligible teammate can give code-owner approval. Maintainers merge promptly once GitHub's requirements are met. Ship further improvements in follow-up PRs.

On eligible PRs, automated code review reports only merge blockers when ready and on subsequent pushes. Contribution review asks only for essential missing context.

## Issues

When work needs discussion, use an [issue template](../../.github/ISSUE_TEMPLATE/). Keep one issue per feature with checkboxes or sub-issues as needed. For unrelated bugs, flaky checks or tooling snags, check open issues before suggesting a separate issue at handoff.

Set the native issue Type (Feature, Task, or Bug) and assign the contributor doing the work. Optional labels identify the area (app, core, UI) or agent tooling issues (`agent-dx`). The January MVP milestone tracks launch work.

## Commits, branches, and PRs

Use short imperative commit messages and PR titles like `Fix track error message layout`, without prefixes like `feat:`. Never start branch names, issue titles, or PR titles with `codex/`.

Before handoff, [verify the change](verify.md) and check that the assignee and any labels still match.

Shared dependency changes follow [tooling](../tooling/README.md#dependencies).
