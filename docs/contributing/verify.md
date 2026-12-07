# Verifying changes

Before handoff, run `pnpm format`, `pnpm verify`, and `pnpm run doctor` from the repository root. A failed format check means run `pnpm format` and verify again, not report it.

`pnpm verify` skips:

- Web database, relay, and MCP tests without test servers; see [the web app README](../../apps/web/README.md#tests). CI runs them.
- Browser tests: `pnpm tracks test:e2e`.
- The Rust converter: `cargo test --manifest-path tools/gtf-to-big-gene-pred-plus/Cargo.toml --locked`.

Run them when your change touches what they cover, and note any unrun check briefly in the PR's **Risk** section.

## Evidence

Show the change working in the PR's **Evidence** section—do not substitute click-through instructions or test-file lists. Match evidence to the kind of change:

- Visual bug fix or layout change: one or two screenshots showing the broken and fixed (or before and after) state.
- Multi-step interaction or new feature flow: a short deterministic video recording (~10–25 s `.mp4`) of the flow, captured with `verify-web`.
- Non-visual change (refactor, performance optimization, render budget, API, lint, or schema change): a short Markdown table or list of before and after values, command outputs, timings, or counts.

Keep PR bodies tidy when attaching media:

- Attach screenshots and videos directly to the PR or issue; never commit them to the repository.
- Put before and after (or broken and fixed) screenshots side by side in a Markdown table instead of stacking full-width images inline.
- Size tall or large images with `<img src="..." width="..." alt="..." />` when full width overwhelms the description.
- Collapse extra screenshots, videos, or longer measurement tables inside `<details><summary>...</summary>...</details>` so the summary, evidence, and risk stay scannable.

## Lint

Suppress an intended exception with `oxlint-disable-next-line <rule> -- <reason>`; unused suppressions fail. Use `react-doctor-disable-next-line` for React Doctor-only findings. Do not add catch-and-log helpers to satisfy `no-floating-promises`. Import boundaries live in `.oxlintrc.json` and `apps/web/.oxlintrc.json`, with examples in `lint/policy.test.mjs` and `apps/web/lint/policy.test.mjs`; change both together.

## React Doctor

It does not block merging. Report findings your change caused and leave existing ones.

## Automated reviews

The advisory OpenCode reviewers' instructions are in `.opencode/agents/` and their triggers in `.github/workflows/`. Preview a code review locally with:

```sh
opencode run --standalone --auto --agent review --model vercel/openai/gpt-6-luna \
  "Preview PR #123 in weng-lab/genomebrowser. Reply with the proposed comments and their locations; do not post or change anything on GitHub."
```
