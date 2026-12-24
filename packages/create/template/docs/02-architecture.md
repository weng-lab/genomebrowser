# Architecture

The page contains browser controls and the genome display. Controls own their local state, such as whether a dialog is open. Shared stores connect navigation, tracks, and rendering.

## Shared state

The app creates one set of stores outside React rendering:

- `useBrowserStore`: assembly, region, dimensions, and highlights.
- `useTrackStore`: registered modules and displayed tracks.

Controls and the genome display use the same stores. A second independent browser needs its own store instances and controls connected to them. Reloading the page recreates the stores; persistence is not configured.

## Browser sizing

`GenomeBrowser` follows its container automatically. Set `scale={1.25}` on it to enlarge the complete SVG while keeping the same genomic region. For a fixed width, use `sizing="fixed"` and configure `trackWidth` in the browser store. No application resize observer is needed.

## Modules and collections

A **module** provides reading and rendering behavior for a track type. A **collection** lists datasets and their configuration. Adding another BigWig dataset requires a collection entry, not another module.

Your editor validates the default collection against the schema installed with `@weng-lab/genomebrowser-tracks`. Projects that [customize the registered modules](03-customization.md#extend-the-interface-or-track-types) generate their own schema.

## Why the track picker stays on the page

`src/stores.ts` creates the track store with a coordinate ruler. `TrackSelect` adds the `defaultTrackIds` tracks after the ruler when mounted, even while its dialog is closed. Those IDs also define the selector's Reset selection. The ruler is not a collection entry, so the selector does not list it, and Reset or Submit leaves it in place.

Keep the selector mounted with `open={false}` when closed. Conditional mounting delays startup tracks until the dialog opens; remounting can reapply the initial selection. Keep the collection array stable to avoid reparsing unchanged configuration.

For API details, use the [installed package documentation](../AGENTS.md#package-documentation).
