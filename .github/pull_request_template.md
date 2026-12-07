<!--
Write as if showing a manager what you shipped: outcomes first, plain English, scannable in under a minute.
Describe the final change, not the investigation behind it.
Skip file-by-file diff recaps, test-file inventories, CI check logs, and implementation play-by-play.
Explanations that need more than a few sentences belong in the issue, an ADR, or code comments.
-->

## Summary

<!-- 1–3 plain sentences on what changed for the user or package consumer, and why. -->

## Evidence

<!-- Show the change working; don't write click-through instructions for the reviewer. -->
<!-- - Visual or layout change: before and after screenshots side by side in a Markdown table. -->
<!-- - Interactive or multi-step flow: a short video recording (~10–25 s) of the user journey. -->
<!-- - Non-UI change (refactor, lint, API, performance): a compact before/after table, command output, or metric delta. -->
<!-- - Docs-only: remove this section. -->
<!-- Keep media compact: cap large image widths with <img width="...">, and put extra stills or long tables in <details>. -->
<!-- If live capture was blocked, state the exact blocker in one line. -->

## Risk

<!-- Write in plain English for a skeptical reviewer — no internal function names, test inventories, or implementation jargon. -->
<!-- Use 1–3 short bullets covering only what applies: -->
<!-- - What could break or change for users or package embedders (call out published package APIs or saved session/database changes). -->
<!-- - Rollback, only if reverting does not cleanly undo the change (such as migrations, saved data, or published exports). -->
<!-- - Honest gaps: anything meaningful that was not checked (such as narrow viewports, live multi-tab sync, or skipped test suites). -->

<!-- End with "Closes #123" when this pull request resolves an issue. -->
