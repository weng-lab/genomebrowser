# Genomebrowser

pnpm monorepo for an embeddable React genome browser.

## Knowledge base

Take implementation patterns from the code. Read [docs/glossary.md](docs/glossary.md) first on most tasks so terms match, then only what the change needs:

- React, embedded UI, and web-agent invariants: [code standards](docs/design/code-standards.md)
- For web forms, menus, and editors, see the [design system examples](docs/design/design-system.md#common-web-tasks).
- Package roles and where features/components belong: [architecture](docs/design/architecture.md), [feature placement](docs/design/feature-placement.md)
- Adding a first-party track or changing its schema: [track registration and verification](docs/tooling/README.md#first-party-tracks)
- Start bug fixes with [fix-bug](.agents/skills/fix-bug/SKILL.md) before editing the implementation.
- Tests and verification: [testing](docs/contributing/testing.md), [verify](docs/contributing/verify.md)
- Consumer package docs (`packages/*/docs/`): [writing docs](docs/writing/README.md)
- Recorded decisions: [ADRs](docs/adr/README.md)
- [Contributing](docs/contributing/README.md) covers PR scope and the review lifecycle. See [REVIEW.md](REVIEW.md) for code review.

## Standing rules

- Before handing off a change, run `pnpm format` and `pnpm verify` from the repository root (`pnpm run doctor` remains available as an optional manual diagnostic tool). For user-facing UI or interaction changes in `@weng-lab/web` (or package UI rendered in it), also run the `verify-web` skill to verify the flow live and capture PR evidence.
- Browser tests run separately from `pnpm verify`. Run `pnpm tracks test:e2e` for track rendering or interaction changes and `pnpm web test:e2e` for workspace flows. See [verification](docs/contributing/verify.md) for setup.
- Ask the user before adding a new cross-feature dependency edge to `allowedFeatureDeps` in `apps/web/lint/rules/import-boundaries.mjs` or committing changes from outside this session.
- Consumer docs live in `packages/*/docs/` and ship with npm packages; update affected reference pages and `docs/03-reference/README.md` when public exports or behavior change.
- Before changing the Next.js app, read its installed `apps/web/node_modules/next/dist/docs/index.md` and follow that version.
- Load the `github-contribution` skill before opening, editing, or commenting on any GitHub issue or PR.
- When user-facing features in `@weng-lab/web` change, update `.agents/skills/verify-web/` (especially its `features/` map) from the user's point of view in the same change.
- Leave unrelated bugs, flaky checks, or tooling snags out of the current PR; check open issues first and note them at handoff.
