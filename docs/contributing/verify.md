# Verifying changes

Run `pnpm format` and `pnpm verify` from the repository root before handoff. If formatting fails, run `pnpm format` and re-verify.

`pnpm verify` runs two phases. `pnpm verify:checks` runs formatting, lint, type checks and builds with up to four Turbo tasks at once. `pnpm verify:tests` reuses those builds and runs one package suite at a time. Vitest still runs files in parallel, with up to six workers in the web suite. This keeps builds and other suites from competing with slow browser tests for CPU.

CI runs static checks and builds, package tests, web tests and Rust tests on separate runners. Only the web tests start PostgreSQL and Redis. That job also runs the [track](../../packages/tracks/test/browser/) and [web](../../apps/web/README.md#browser-journeys) Playwright journeys. On failure, download traces and screenshots from `track-test-results` or `web-test-results`. The required **Verify** check needs every group to succeed. Each JavaScript job restores its own Turbo cache and runs the same commands as local verification. Turbo checks task inputs on every run. Repository checks that inspect tracked paths and documentation always run.

Editing a library README or Markdown under its `docs/` still runs formatting and repository checks without rebuilding the library. The generator still checks that the starter includes its required documentation. The UI test command type-checks `test/` before running Vitest. A UI test edit reruns UI lint, formatting and tests without rebuilding consumers. Keep the UI [cache inputs](../../packages/ui/turbo.json) in sync with its TypeScript and Vite inputs.

`pnpm verify` skips (run when touching those areas, and note any unrun check briefly in the PR's **Risk** section):

- Web DB, Redis relay, and MCP integration tests without test servers (see [apps/web/README.md](../../apps/web/README.md#tests); CI runs them).
- For track rendering or interactions, run `pnpm tracks test:e2e` with [Chromium and local fixtures](../../packages/tracks/test/browser/). For workspace flows, run `pnpm web test:e2e` with the [local services](../../apps/web/README.md#browser-journeys). CI runs both in the web job.
- Rust converter tests: `cargo test --manifest-path tools/gtf-to-big-gene-pred-plus/Cargo.toml --locked`.

## Review a browser journey

Open the `web-journeys` artifact on a successful pull request run or look under `apps/web/test-results/` after `pnpm web test:e2e`. Inspect the named PNGs at full size for clipped labels, overlaps and obscured controls. CI keeps them for seven days. A failed run has a separate `web-test-results` artifact with traces.

Review the screenshots manually. If you spot a problem, reproduce it with [verify-web](../../.agents/skills/verify-web/SKILL.md) before changing code.

## Evidence

Show the change working in the PR's **Evidence** section—do not substitute click-through instructions or test-file lists. Match evidence to the change:

- **Visual fix or layout change:** 1–2 screenshots showing broken/fixed or before/after (side by side in a Markdown table; use `<img src="..." width="..." alt="..." />` if tall/wide).
- **Multi-step interaction or new feature flow:** short deterministic video recording (~10–25 s `.mp4`) captured with `verify-web`.
- **Non-visual change (refactor, perf, render budget, API, lint, or schema):** compact Markdown table of before/after values, command outputs, timings, or counts.

Upload media directly to GitHub (never commit to git, enforced by `pnpm lint:media`). Collapse extra screenshots, videos, or long tables inside `<details>` so the summary, evidence, and risk stay scannable.

## Lint & manual React Doctor notes

- `pnpm run doctor` is an optional manual diagnostic tool (pinned in `package.json`, configured by `doctor.config.json`) for targeted investigations of React effects, subscriptions, and stores. It does not run in CI and is not required for handoff. Use `react-doctor-disable-next-line` only for intentional exceptions to React Doctor-only findings, and keep the pinned version when comparing branches.
- Do not add catch-and-log wrappers just to silence `no-floating-promises`.
- When changing import boundaries in `.oxlintrc.json` or `apps/web/lint/rules/import-boundaries.mjs`, update `lint/policy.test.mjs` and `apps/web/lint/policy.test.mjs` fixtures together.

## Previewing automated reviews

Preview `.opencode/agents/review.md` locally without posting to GitHub:

```sh
opencode run --standalone --auto --agent review --model vercel/openai/gpt-6-luna \
  "Preview PR #123 in weng-lab/genomebrowser. Reply with the proposed comments and their locations; do not post or change anything on GitHub."
```
