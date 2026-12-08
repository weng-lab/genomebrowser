# Tooling

## Builds

Package scripts own their commands; `turbo.json` owns ordering and caching. Keep cross-package build ordering in Turbo (except library `prepack` hooks, which run `build:checked` outside Turbo so packs never ship stale output). Every Turbo task's `inputs` must cover every file and environment variable it reads.

## Dependencies

Workspace dependency rules (`workspace:`, `catalog:`, `catalog:native`, peer-to-dev mirroring, template isolation, bundled docs metadata) are enforced by `pnpm lint:deps` (`lint/workspace-deps.mjs`).

- Keep MUI and MUI X within `@weng-lab/ui-components`' peer ranges, and upgrade their majors together.

## Collection schemas

Never edit `packages/tracks/schemas/trackCollection.schema.json` by hand. Regenerate from the repo root after changing track module schemas:

```sh
pnpm exec turbo run build --filter=@weng-lab/genomebrowser-tracks...
node packages/core/dist/cli.js schema --from './packages/tracks/dist/genomebrowser-tracks.es.js#firstPartyTrackModules' --out packages/tracks/schemas/trackCollection.schema.json
```

If the tracks build fails on a stale track count, run `pnpm --dir packages/tracks exec vite build` and regenerate. `packages/create/template` has its own `schema` / `schema:check` scripts not run by `pnpm verify`.

## Releases

See [releases](releases.md).
