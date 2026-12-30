---
name: verify-renders
description: Investigate React re-renders on demand when debugging or improving rendering performance.
---

# Verify renders

1. Measure the interaction before changing it. Run `pnpm renders` from the repository root so Turbo builds the workspace dependencies first. Narrow the run with `pnpm renders --filter=./packages/core`, `pnpm renders --filter=./packages/tracks -- panCommit` or `pnpm renders --filter=./apps/web`.
2. For a missing scenario, start from an existing `debug/*.renders.tsx`. Drive a real action with [`probe.measure`](../../../packages/render-probe/README.md) and print `report.pick(...)` or `report.why(name)`.
3. Identify which props, state or context changed. Check selectors and object identity before adding memoization.
4. Rerun the same interaction and compare the reports. Keep counts out of CI. Test user-visible behavior in the [regular suite](../../../docs/contributing/testing.md).
