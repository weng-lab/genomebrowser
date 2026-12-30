---
name: fix-bug
description: Reproduce and fix a reported defect or regression in the web app, a package or tooling. Use before editing the implementation for a bug fix.
---

# Fix a regression

1. **Pin down the symptom.** Record the starting state, action, expected outcome and actual outcome. Derive the expectation from the report or contract. Read the closest existing tests. For a web interaction, use [verify-web](../verify-web/SKILL.md) on the unfixed version, inspect the screen and capture the failure. Clean up its server before starting Playwright Test.
2. **Prove the failure first.** Pick the [narrowest real boundary](../../../docs/contributing/testing.md#decide-on-every-change). Run the relevant test on unfixed code. If it misses the bug, extend it or add one focused case. Save the command and the observed mismatch. A broken fixture, missing service, unrelated timeout or assertion on a mock proves nothing. If the test passes, correct the reproduction before editing the implementation.
3. **Make the smallest fix.** Run the same test unchanged and check that the failing assertion now passes. Run adjacent cases. When behavior crosses a boundary, run the existing integration test or journey that uses it.
4. **Check what the user sees.** For UI fixes, repeat the original steps with verify-web, inspect the before and after at the same viewport, try one adjacent action and check browser errors. Reopen saved changes. Keep the [evidence](../../../docs/contributing/verify.md#evidence) and clean up.
5. **Report the result.** Follow [verification](../../../docs/contributing/verify.md). Give the failing observation and passing result in one line in the PR, along with relevant proof. For example, “Reopening a saved group lost both hidden flags before the fix. Afterward both bookmarks stay hidden and still navigate.”

If a symptom is visual and only reproducible by inspection, use reproducible before/after captures and explain why an automated assertion would be misleading. When reproduction is blocked, report the attempted check and missing prerequisite. Never claim a passing test demonstrated a failure it did not reproduce.
