# Testing

Keep a test only when it catches real breaks cheaply. Skip tests that only restate a constant, copy, or style, or require elaborate mocking.

## The two-edit check

Keep a test only if it fails when you **break the behavior** (wrong value, skipped effect, run twice) and passes when you **change only the internals**. Before keeping a new test, break the behavior once to confirm it fails with the expected wrong value, then restore the code. Avoid `toHaveBeenCalled` on first-party helpers; assert only calls that cross a public, service, or package boundary.

## Where tests call in

| Package    | Call in through                                                                                                                    | Assert                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `reader`   | Public reader API on fixture files over HTTP range requests, public parsers                                                        | Decoded records, parsed and rejected input                         |
| `core`     | Mounted `GenomeBrowser`, documented store operations, track-module contract                                                        | Rendered output, store state, callbacks                            |
| `tracks`   | Module mounted in `GenomeBrowser` with a fixture via `mountTrack`                                                                  | Rendered output, tooltip text, setting effects                     |
| `ui`       | User workflow on the component                                                                                                     | Screen content or browser store state                              |
| `apps/web` | Routes/persistence with real Postgres & Redis, MCP endpoint, or client session lifecycle against a contract-correct session server | Responses, stored sessions, tool results, conflicts, rendered data |
| `create`   | CLI executable in a temporary directory                                                                                            | Generated files, exit code, output                                 |

Keep internals real; fake only at an explicit external boundary. When behavior is hard to reach from its interface, improve the interface instead of adding test-only exports or switches. Derive expected values from the requirement, never from running the implementation.

## Other test types

- **Browser tests:** Only when correctness depends on layout, hit testing, focus, scrolling, or APIs jsdom lacks.
- **Private unit tests:** Only for correctness or performance risks public tests cannot reach (e.g., gene geometry, binary decoding); state the risk in a one-line suite comment.
- **Render budgets** (`*.renders.test.tsx`): Measure committed render counts, not behavior; use the `verify-renders` skill.

When a refactor breaks a test while supported behavior did not change, delete the test or move it to the boundary.
