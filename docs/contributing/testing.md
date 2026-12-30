# Testing

Name the failure a user or package consumer would notice. Start with the closest existing test. Extend it when the same action and outcome already belong together.

## Decide on every change

| Change                                            | Smallest useful proof                                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New web workflow or browser interaction           | Add or extend one [Playwright journey](../../apps/web/e2e/) when the outcome depends on browser behavior or app wiring. Reopen saved work and use it.                                 |
| Isolated rule or control in an existing flow      | Exercise the public function or mounted component. Keep input variations here so the journey only covers the workflow once.                                                           |
| Bug fix                                           | Reproduce the exact symptom on unfixed code at the narrowest real boundary. Fix it and rerun the same assertion. Use Chromium when the bug depends on browser behavior or app wiring. |
| Published contract                                | Exercise the public API, mounted component or executable. Assert the outcome a consumer relies on.                                                                                    |
| Track interaction or SVG layout                   | Use the [track browser](../../packages/tracks/test/browser/) for pointer targets, drag, resize and interactions between tracks.                                                       |
| Track appearance or display mode                  | Inspect and compare a [render snapshot](#track-render-snapshots). Check values a user reads separately.                                                                               |
| Authorization, persistence, concurrency or sync   | Exercise the route, database or relay with real PostgreSQL or Redis where relevant. Control request ordering for client races.                                                        |
| Rendering performance                             | Measure an interaction with a render budget (`*.renders.test.tsx`). Use [verify-renders](../../.agents/skills/verify-renders/SKILL.md).                                               |
| Refactor already covered, copy or cosmetic change | Run the relevant checks. Skip a new test when it would just repeat the implementation. Capture [visual evidence](verify.md#evidence) where relevant.                                  |

Explain your choice briefly in the PR. For fixes include what failed before the fix and what passed afterward. See [fix-bug](../../.agents/skills/fix-bug/SKILL.md).

## A web journey

Follow [saved regions](../../apps/web/e2e/saved-regions.spec.mts). Start with the [shared workspace](../../apps/web/README.md#browser-journeys), interact by role and accessible name, and wait for a visible outcome. A group that still hides its bookmarks after reload and navigates to the chosen gene proves more than a successful click or save notification.

Run `pnpm web test:e2e saved-regions` to focus that file. Use [verify-web](../../.agents/skills/verify-web/SKILL.md) to explore nearby cases and inspect layout. Keep the journey short. Put input combinations and protocol edge cases in focused tests. Avoid rebuilding the workspace in jsdom, intercepting app routes to return the desired result, and waiting a fixed number of milliseconds.

If a layout would be hard to judge from the asserted values, call `await captureJourney(page, "saved-regions")` with a unique name after the visible result settles. Use only synthetic data. Keep the assertion that proves the behavior and use the [screenshot](verify.md#review-a-browser-journey) for manual inspection.

## A track journey

Start with the [track browser](../../packages/tracks/test/browser/). Mount the smallest useful set of tracks with local files. Use real pointer and keyboard input. Check the displayed value, visible selection or callback a host receives. For example, [signal hover](../../packages/tracks/test/browser/signal.e2e.ts) checks what happens when the pointer crosses from a measured zero into a gap.

Run `pnpm tracks test:e2e signal` to focus that file. Keep data transformations, display permutations and render budgets in Vitest. If a test needs to invent SVG geometry or simulate a drag by dispatching a string of events, move that behavior to Chromium.

## The two-edit check

A useful test fails when you break the behavior and keeps passing when you change only internals. Get the expected value from a requirement, fixture or independently worked example. For a new behavior, deliberately break it once, check the failure and restore it. A regression that already failed for the reported reason on unfixed code has passed that check.

Assert calls only at real boundaries such as consumer callbacks or requests to another service. Keep the path between input and outcome real. A test that fails on a harmless refactor needs to move to the boundary or go.

## Where tests call in

| Package    | Entry point and outcome                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reader`   | Decode fixture files over HTTP range requests or pass good and malformed input to public parsers.                                                                       |
| `core`     | Mount `GenomeBrowser`, use documented store operations or exercise the module contract. Check output, state or callbacks.                                               |
| `tracks`   | Use `mountTrack` for isolated rendering and settings. Use the [track browser](#a-track-journey) when layout or input matters.                                                         |
| `ui`       | Use the component and check screen content or browser store state.                                                                                                      |
| `apps/web` | Use the workspace, a route or MCP. Check reopened data, responses or tool results. For client lifecycle tests, control when server responses arrive and check recovery. |
| `create`   | Run the executable in a temporary directory. Check generated files, exit code and output.                                                                               |

Use a private entry point only for a risk public tests cannot reach, such as geometry or binary decoding. Name the risk in a one-line suite comment. Avoid test-only exports and switches.

## Track render snapshots

Mount each track and user-selectable display mode with a fixed fixture, region and width. Export with `exportBrowserImage(svg, "svg")` and use `toMatchFileSnapshot` with a `.svg` file. Open both images before accepting a change. Explain the intended visual difference in the PR and remove recurring noise in the shared export helper.
