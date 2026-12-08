# Architecture

Genomebrowser is built primarily for embedding in Weng Lab host sites (SCREEN, PsychSCREEN, Factorbook) while also supporting standalone developer apps. Real integration needs guide design; app-specific workflows should not require changes to browser internals. Experience justifies abstractions; existing package contents are evidence, not sacred boundaries.

Recorded decisions live in [docs/adr/](../adr/README.md).

## Package roles

- **`packages/core`** (`@weng-lab/genomebrowser`): Embeddable browser runtime, stores, and track-module contracts. Keep sizing, data-controller lifetime, and SVG/paint ownership with `GenomeBrowser`, `BrowserProvider`, and `BrowserCanvas` respectively so callers do not coordinate those lifetimes.
- **`packages/reader`** (`@weng-lab/genomic-reader`): Standalone genomic file readers (usable without the browser).
- **`packages/tracks`** (`@weng-lab/genomebrowser-tracks`): First-party track modules combining core and reader.
- **`packages/ui`** (`@weng-lab/genomebrowser-ui`): Optional composable embedding controls for host sites.
- **`packages/create`** / **`packages/render-probe`**: Starter generator and private render-budget test utility.
- **`apps/web`**: Product Next.js app (one consumer of the packages, not the source of every shared component's requirements).

For ownership and placement rules, see [feature placement](feature-placement.md). For web app runbooks, see `apps/web/README.md`.
