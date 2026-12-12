# Genome browser project

## Package documentation

Before changing a package integration, read the relevant documentation index under the application's `node_modules`, then follow its links to the guides and API references for the task. These docs describe the installed version; prefer them over remembered APIs or documentation from another version:

- `node_modules/@weng-lab/genomebrowser/docs/README.md`. Runtime, stores, assemblies, and custom track modules.
- `node_modules/@weng-lab/genomebrowser-tracks/docs/README.md`. Built-in tracks, configuration, settings, and data sources.
- `node_modules/@weng-lab/genomebrowser-ui/docs/README.md`. Track selection, navigation, and highlights.
- `node_modules/@weng-lab/genomic-reader/docs/README.md`, when installed for direct use. File readers, chromosome sizes, and cytobands.

Template-specific guidance is in `docs/`, including production search setup in `docs/04-deployment.md`.

## Verification

Run these checks before finishing:

```sh
npm run format:check
npm run lint
npm run typecheck
npm run build
```

For UI changes, also verify the affected workflow in the browser, including narrow-screen layout. Report anything you could not verify.

The default collection uses the schema installed with `@weng-lab/genomebrowser-tracks`. Adding datasets needs no regeneration. If you change `myModules` in `src/stores.ts`, run `npm run schema` and set `$schema` in `collections/default-tracks.json` to `../schemas/trackCollection.schema.json`. Commit the generated file and regenerate it whenever the registered modules or their schemas change.

## Non-obvious constraints

- Zustand store names must begin with `use`; React tooling treats them as hooks.
- `TrackSelect` initializes default tracks on mount, even while closed. Conditional mounting delays initialization; remounting can reset selection.
- The Vite search proxy is development-only. Production needs a server endpoint; keep `SCREEN_API_KEY` server-side, never in a `VITE_` variable.
- Do not invent genomic data URLs. Use supplied or existing URLs, or `YOUR_URL_HERE` in examples.
