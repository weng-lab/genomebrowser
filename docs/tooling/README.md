# Tooling

## Builds

Package scripts own their commands; `turbo.json` owns ordering and caching. Keep cross-package build ordering in Turbo (except library `prepack` hooks, which run `build:checked` outside Turbo so packs never ship stale output). Every Turbo task's `inputs` must cover every file and environment variable it reads.

## Dependencies

Workspace dependency rules (`workspace:`, `catalog:`, `catalog:native`, peer-to-dev mirroring, template isolation, bundled docs metadata) are enforced by `pnpm lint:deps` (`lint/workspace-deps.mjs`).

- Keep MUI and MUI X within `@weng-lab/ui-components`' peer ranges, and upgrade their majors together.

## First-party tracks

For an existing track, start at its `packages/tracks/src/<name>/index.ts`. [BigWig](../../packages/tracks/src/bigwig/index.ts) is a small example that connects the schema, fetcher, renderers, settings, and tooltip.

When adding a module, make three registration edits in `packages/tracks`.

1. Export `./<name>` in [package.json](../../packages/tracks/package.json). Follow `./bigwig` for the declaration and JavaScript paths. TypeScript, Vite, and Vitest use those exports.
2. Append the module to [firstPartyTrackModules](../../packages/tracks/src/lib.ts). The tuple order is public.
3. Add the corresponding entry to the independent [package check](../../packages/tracks/scripts/verify-package.mjs). Include any runtime helpers and specify `type` when it differs from the subpath, as for `/ccre`.

Use [the BigWig tests](../../packages/tracks/test/files/bigwigModule.test.tsx) as an example of exercising the public import with [mountTrack](../../packages/tracks/test/mountTrack.tsx). Cover display modes with [render snapshots](../contributing/testing.md#track-render-snapshots). Update the [module reference](../../packages/tracks/docs/03-reference/01-trackModules/README.md), [export index](../../packages/tracks/docs/03-reference/README.md#public-export-index), and [registry order](../../packages/tracks/docs/03-reference/02-collectionsAndSchemas/firstPartyTrackModules.md).

After changing the registry or a module schema, run `pnpm schema:tracks` from the repo root. It rebuilds the modules and regenerates [the collection schema](../../packages/tracks/schemas/trackCollection.schema.json) shipped with the tracks package. Never edit that file by hand. Review the diff and run `pnpm verify`. For custom modules in a generated app, follow the [starter instructions](../../packages/create/template/AGENTS.md#verification).

## UCSC interval annotations

[Generate hg38 BigBeds for Simple Repeats, Gaps, Segmental Duplications, and phastCons Conserved Elements](../../tools/ucsc-annotations-to-bigbed/README.md) from the UCSC annotation tables.

## RefSeq data

[Generate the hg38 RefSeq BigGenePred files](../../tools/refseq-to-biggenepred/README.md) from the UCSC genePred tables used by the NCBI RefSeq track set.

## GWAS Catalog data

[Generate the hg38 GWAS Catalog BigBed](../../tools/gwas-catalog-to-bigbed/README.md) from the UCSC association table.

## Releases

See [releases](releases.md).
