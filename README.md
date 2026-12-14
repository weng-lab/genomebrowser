# Weng Lab Genome Browser

**An embeddable React genome browser.** Stream BigWig, BigBed, BAM, and more straight from the browser, add your own track types, and drop it into any site, use our standalone web app, or start a full app with `npm create`.

[![npm](https://img.shields.io/npm/v/@weng-lab/genomebrowser?label=%40weng-lab%2Fgenomebrowser)](https://www.npmjs.com/package/@weng-lab/genomebrowser)
![React 19](https://img.shields.io/badge/React-19.2%2B-61dafb?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)

[Quick start](#quick-start) · [Packages](#packages) · [Documentation](#documentation) · [Develop this repo](#develop-this-repo)

## Highlights

- **Embed it anywhere.** `GenomeBrowser` is a React component backed by two stores your app owns, so pages can read and drive the view, link several browsers, or save the setup.
- **Ready-made tracks.** BigWig, BigBed, BAM, MethylC, genes, cCREs, dynseq, and more, read straight from remote files without a server in between.
- **Your own track types.** Write a module with a fetcher, an SVG renderer, a settings form, and tooltips, and it works like the built-in tracks.
- **Track collections.** Describe catalogs of tracks in JSON, validate them with a schema CLI, and let people pick tracks with the optional UI controls.
- **Agent-ready docs.** Every package ships its docs inside `node_modules`, so coding agents read the docs for the version you installed.

## Quick start

Create a new application:

```sh
npm create @weng-lab/genomebrowser@2.0.0 my-browser
```

Or add the browser to an existing React app:

```sh
pnpm add @weng-lab/genomebrowser@2.0.0 @weng-lab/genomebrowser-tracks@2.0.0 react@^19.2.0 react-dom@^19.2.0 @emotion/react@11 @emotion/styled@11 @mui/material@7
```

```tsx
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr1", start: 1_000_000, end: 1_100_000 },
});

const useTrackStore = createTrackStore({
  modules: [bigWigModule],
  tracks: [
    bigWigModule.create({
      base: { id: "signal", title: "Signal" },
      config: { url: "YOUR_URL_HERE" },
    }),
  ],
});

export function BrowserPage() {
  return <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />;
}
```

Replace `YOUR_URL_HERE` with a BigWig URL the browser can reach. The [core README](packages/core/README.md) covers runtime requirements and the next steps.

## Packages

| Package                                             | What it does                                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [`@weng-lab/genomebrowser`](packages/core)          | The embeddable React runtime: rendering, browser and track state, and the track-module APIs. |
| [`@weng-lab/genomebrowser-tracks`](packages/tracks) | BigBed, BigWig, BulkBed, CAVE, cCRE BigBed, MethylC, Gene, BAM, dynseq, and Ruler modules.   |
| [`@weng-lab/genomebrowser-ui`](packages/ui)         | Optional app controls, such as track selection from collections and cytoband navigation.     |
| [`@weng-lab/genomic-reader`](packages/reader)       | Read genomic files and chromosome sizes by region, with or without the browser.              |
| [`@weng-lab/create-genomebrowser`](packages/create) | Generates an editable browser application on the stable v2 packages.                         |

All five public packages are versioned independently and use the `latest` npm dist-tag for stable releases.

The [web app](apps/web/README.md) (`@weng-lab/web`) is the Weng Lab's own product built on these packages. It adds saved sessions, a workspace layout, saved regions, an integrated agent, and an MCP endpoint that lets agents drive an open session.

## Documentation

The core, tracks, UI, and reader packages ship their documentation in `docs/`. Before writing or changing an integration, open the relevant index from your application's directory:

- `node_modules/@weng-lab/genomebrowser/docs/README.md`
- `node_modules/@weng-lab/genomebrowser-tracks/docs/README.md`
- `node_modules/@weng-lab/genomebrowser-ui/docs/README.md`
- `node_modules/@weng-lab/genomic-reader/docs/README.md`

These bundled docs describe the installed version; the default branch may document a different one. Include this instruction in your application's `AGENTS.md` when using coding agents. Generated applications already include it.

To browse them here, start with the [core documentation](packages/core/docs/README.md).

## Develop this repo

This is a pnpm monorepo. Maintainer guidance lives in the [maintainer docs](docs/README.md) and the [contribution guide](docs/contributing/README.md), and the [release guide](docs/tooling/releases.md) covers version selection and publication.

### Setup

Use Node.js 24 or newer and the pnpm version declared in `package.json`, then install workspace dependencies from the repository root:

```sh
pnpm install --frozen-lockfile
```

Start PostgreSQL and Redis as the [web app guide](apps/web/README.md#run-locally) describes, then start the web app:

```sh
pnpm dev
```

Open `http://localhost:3000/browser` and sign in with Clerk. Session IDs select sessions and are not credentials. See the [web app guide](apps/web/README.md) for setup and [feature placement](docs/design/feature-placement.md#web-app-appsweb) for where to add components and commands.

The workspace packages use the root Oxlint and Oxfmt installations and pin their framework and TypeScript dependencies in their own manifests.

### Commands

Run `pnpm verify` from the repository root for the usual workspace check. It runs formatting checks, lint, builds, and tests. Use the individual commands below for focused work.

Turborepo runs each task in the workspace projects that define it, follows package dependencies, and reuses results from its local cache. See [tooling](docs/tooling/README.md#builds) for how tasks are ordered and cached.

| Task             | Workspace           | Focused example                                                            |
| ---------------- | ------------------- | -------------------------------------------------------------------------- |
| Verify workspace | `pnpm verify`       | Run from the repository root for the full check.                           |
| Build            | `pnpm build`        | `pnpm exec turbo run build --filter=@weng-lab/genomebrowser-tracks`        |
| Test             | `pnpm test`         | `pnpm exec turbo run test --filter=@weng-lab/genomebrowser-tracks`         |
| Typecheck        | `pnpm typecheck`    | `pnpm exec turbo run typecheck --filter=@weng-lab/genomebrowser-tracks`    |
| Lint             | `pnpm lint`         | `pnpm exec turbo run lint --filter=@weng-lab/genomebrowser-tracks`         |
| Check formatting | `pnpm format:check` | `pnpm exec turbo run format:check --filter=@weng-lab/genomebrowser-tracks` |
