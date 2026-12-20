# Browser store

`createBrowserStore` creates state for a browser's assembly, visible region, sizing configuration, selection mode, and highlights. Pass the resulting stable hook to [GenomeBrowser](GenomeBrowser.md).

## Usage

```tsx
import { createBrowserStore, hg38 } from "@weng-lab/genomebrowser";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr1", start: 1_000_000, end: 1_100_000 },
});

export function RegionReadout() {
  const region = useBrowserStore((state) => state.region);
  return (
    <output>
      {region.chromosome}:{region.start}-{region.end}
    </output>
  );
}
```

The factory returns a Zustand hook. Name it with a `use` prefix. Create it at file scope to share it, as above, or once inside each component for independent browsers. Recreating a store during rendering resets that state.

In React components, select displayed values and actions through the hook. For example, `useBrowserStore((state) => state.setRegion)` supplies an action for event handlers without subscribing to region changes. Use `getState()` outside React or for a deliberate event-time snapshot; it does not subscribe and cannot keep rendered values updated. The [getting-started example](../../01-gettingStarted/01-firstBrowser.md#access-browser-state-and-actions) demonstrates both state and action selection. The imperative snippets below illustrate calls outside React.

Use `subscribe(listener)` for external subscriptions and unsubscribe when their owner is disposed. The application owns the store's lifetime; unmounting a browser does not discard it. Use the actions below to preserve validation rather than bypassing them with Zustand's `setState`.

## createBrowserStore and BrowserStoreInput

`createBrowserStore(input: BrowserStoreInput): BrowserStoreInstance` validates construction input and throws if it cannot create valid state. The initial region is normalized against a copied, frozen assembly; a partially overlapping region is clamped. See [assemblies and regions](../02-assembliesAndRegions/assemblies.md) for coordinate and validation rules.

| Option               | Type                      | Default                                               | Description                                                                            |
| -------------------- | ------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `assembly`           | `AssemblyDefinition`      | Required                                              | Sequence names and bounds, fixed for this store's lifetime.                            |
| `region`             | `GenomicRegion`           | Required                                              | Initial zero-based, half-open visible region. Supply an object; parse text explicitly. |
| `basePairDetail`     | `BasePairDetailSettings`  | `{ maxVisibleBases: 100 }`                            | Inclusive viewport cutoff in bp for nucleotide detail.                                 |
| `marginWidth`        | `number`                  | `24`                                                  | Positive finite left gutter width in logical SVG units.                                |
| `trackWidth`         | `number`                  | `1000`                                                | Positive finite track width for fixed sizing, excluding the margin.                    |
| `fontSize`           | `number`                  | `10`                                                  | Positive finite font size in logical SVG units.                                        |
| `titleSize`          | `number`                  | `12`                                                  | Positive finite track-title font size in logical SVG units.                            |
| `highlights`         | `Highlight[]`             | `[]`                                                  | Initial highlights, validated individually.                                            |
| `selectionMode`      | `BrowserSelectionMode`    | `"pan"`                                               | Initial drag behavior.                                                                 |
| `selectionHighlight` | `SelectionHighlightStyle` | `{ color: "#f59e0b", opacity: 0.25, type: "filled" }` | Style used for newly drawn highlights.                                                 |

Responsive views measure their own width and do not write that measurement into `trackWidth`. Two views sharing a store can have different sizes and scales. See [sizing examples](GenomeBrowser.md#examples).

## BrowserStore and BrowserStoreInstance

`BrowserStore` contains all fields in the input table as initialized state: `assembly`, normalized `region`, `basePairDetail`, `marginWidth`, `trackWidth`, `fontSize`, `titleSize`, `highlights`, `selectionMode`, and `selectionHighlight`. Input defaults are resolved, so these state fields are present. It also contains `isLoading` and the actions below.

`assembly` is readonly; the public action API has no assembly, margin, or typography setter.

### isLoading

`isLoading` is `true` while a mounted browser is loading track data, and `false` otherwise, including before a browser mounts. The default engine blocks pointer interaction during this period. With [`engine="v2"`](GenomeBrowser.md#opt-in-to-continuous-navigation), this aggregate flag still reports pending visible requests. Navigation and ready rows stay available. Speculative reads and camera motion alone do not set it. It sets the value in the same store update as the region change that starts the requests, so a control reading it disables before the next paint. The browser owns this field: it is readonly, not accepted as input, and not meant to be set by the application.

Read it to disable application controls until the browser has settled:

```tsx
function NextRegionButton() {
  const isLoading = useBrowserStore((state) => state.isLoading);
  const region = useBrowserStore((state) => state.region);
  const setRegion = useBrowserStore((state) => state.setRegion);
  const span = region.end - region.start;
  return (
    <button
      disabled={isLoading}
      onClick={() => setRegion({ ...region, start: region.end, end: region.end + span })}
    >
      Next
    </button>
  );
}
```

Two browsers mounted with the same browser store both write `isLoading`, so the value can clear while one of them is still loading.

`BrowserStoreInstance` is `UseBoundStore<StoreApi<BrowserStore>>`, the Zustand hook plus its imperative store API.

## Navigation

### setRegion

`setRegion(region: GenomicRegion): BrowserRegionMutationResult` validates and commits a region using the store's assembly. It intersects partial overlaps with chromosome bounds, rejects non-overlapping regions, and leaves state unchanged on failure.

For text input, handle parsing errors separately from mutation results. This example reads one-based text typed by a person, using the store from Usage:

```ts
import {
  formatDisplayRegion,
  parseDisplayRegion,
  type GenomicRegion,
} from "@weng-lab/genomebrowser";

function goToRegion(input: string) {
  let region: GenomicRegion;
  try {
    region = parseDisplayRegion(input);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid region");
    return;
  }

  const result = useBrowserStore.getState().setRegion(region);
  if (!result.ok) {
    console.error(result.error);
  } else if (result.clamped) {
    console.info(`Showing ${formatDisplayRegion(result.region)}`);
  }
}

goToRegion("chr12:53,372,922-53,423,700");
```

### zoom

`zoom(factor: number, centerBase?: number): BrowserRegionMutationResult` multiplies the current region width by a positive finite factor. Values below one zoom in; values above one zoom out. The target width is rounded to the nearest integer with a minimum of one base, and its start is rounded around the chosen center before normalization.

The default center is the current region midpoint. An explicit center must be a safe integer within the current chromosome's `[0, length)` bounds; it need not lie inside the current visible region.

```ts
const zoomIn = useBrowserStore.getState().zoom(0.5);
if (!zoomIn.ok) console.error(zoomIn.error);

const zoomOut = useBrowserStore.getState().zoom(2, 2_050_000);
if (!zoomOut.ok) console.error(zoomOut.error);
```

Boundary clamping can shorten the requested region. A successful store mutation updates state synchronously; it does not wait for mounted tracks to finish fetching or rendering. See [request behavior](../03-trackDefinition/fetchingData.md#requests-and-result-lifetime).

### BrowserRegionMutationResult and BrowserRegionMutationErrorCode

Both navigation actions return:

```ts
import type { BrowserRegionMutationErrorCode, GenomicRegion } from "@weng-lab/genomebrowser";

type Result =
  | { ok: true; region: GenomicRegion; clamped: boolean }
  | { ok: false; code: BrowserRegionMutationErrorCode; error: string };
```

`BrowserRegionMutationErrorCode` includes every [RegionErrorCode](../02-assembliesAndRegions/regions.md#regionresult-and-regionerrorcode), plus `INVALID_ZOOM_FACTOR` and `INVALID_ZOOM_CENTER`. Even a finite zoom factor can produce an invalid coordinate if the calculated region overflows. Expected navigation failures return a result and leave state unchanged.

## Base-pair detail

`BasePairDetailSettings` is `{ maxVisibleBases: number }`. The cutoff must be a positive integer; it defaults to 100 bp. It measures the visible region, excluding overscan. Invalid construction input throws.

`setBasePairDetail(settings: BasePairDetailSettings): BasePairDetailMutationResult` replaces the settings and updates all mounted browsers using this store. A change in eligibility refreshes track demand without requiring a region change.

```ts
const result = useBrowserStore.getState().setBasePairDetail({ maxVisibleBases: 200 });
if (!result.ok) console.error(result.error);
```

`BasePairDetailMutationResult` is `{ ok: true }` or `{ ok: false; code: "INVALID_BASE_PAIR_DETAIL"; error: string }`. Invalid updates leave state unchanged.

Renderers use [useBasePairDetail](../04-rendererIntegration/useBasePairDetail.md), which also applies a shared width guard with separate entry and exit thresholds. The store holds the bp cutoff; each mounted browser owns its actual width and resulting decision. The hook reference documents resizing, scale, and fetching behavior.

## Fixed width

`setTrackWidth(trackWidth: number): BrowserViewportMutationResult` commits a positive finite logical track width. It affects views using `sizing="fixed"`; it does not change responsive measurements or the genomic region.

`BrowserViewportMutationResult` is `{ ok: true; trackWidth: number }` or `{ ok: false; code: "INVALID_TRACK_WIDTH"; error: string }`. An invalid width leaves the previous value unchanged.

## Selection

`BrowserSelectionMode` is `"pan" | "zoom" | "highlight"`. `setSelectionMode(mode: BrowserSelectionMode): BrowserSelectionMutationResult` replaces the active mode. Zoom and highlight modes remain active after a drag.

`SelectionHighlightStyle` is `Pick<Highlight, "color" | "opacity" | "type">`. It requires `color`; omitted `opacity` and `type` use the highlight rendering defaults.

`setSelectionHighlight(style: SelectionHighlightStyle): BrowserSelectionMutationResult` replaces the complete style. It does not merge omitted fields or restyle existing highlights.

Both setters return `{ ok: true }` on success. On failure, `BrowserSelectionMutationResult` uses the shared [mutation failure shape](trackStore.md#mutation-results) with code `INVALID_SELECTION_MODE` or `INVALID_SELECTION_HIGHLIGHT`. A failure leaves the entire store unchanged.

```ts
useBrowserStore.getState().setSelectionHighlight({
  color: "#2563eb",
  opacity: 0.8,
  type: "outlined",
});
useBrowserStore.getState().setSelectionMode("highlight");
// Drag the data area to add highlights; use "zoom" to navigate or "pan" to restore panning.
```

An unfinished selection is discarded on pointer cancellation, window blur, or changes to the region, drawing geometry, mode, highlight style, or interaction availability. Escape cancels an active drag; releasing the pointer afterward does not commit it. The browser SVG supplies no keyboard navigation or modifier-drag shortcuts; applications own those controls.

Drawn highlights receive a region-based ID such as `chr1:1,000-2,000`. If it is already in use, core appends the first available suffix starting with ` (2)`.

See [selection interactions](../../01-gettingStarted/03-navigationAndSelection.md#select-a-region-by-dragging) for pointer behavior, cancellation, and keyboard responsibilities.

## Highlights

Highlights mark genomic regions across the track area. Add them programmatically with `addHighlight`, or let users draw them in highlight selection mode. The `Highlight` type describes each stored entry.

### Highlight

| Field     | Type                                                  | Default                            | Description                                                                                                                            |
| --------- | ----------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`      | `string`                                              | Required                           | Non-empty identifier used for addition and removal.                                                                                    |
| `name`    | `string`                                              | None                               | Non-empty name to show for the highlight. Names need not be unique. Without one, applications show the ID.                             |
| `region`  | `{ chromosome?: string; start: number; end: number }` | Required                           | Integer bounds with `start < end`. Omit chromosome to show this coordinate range on any chromosome; a supplied name must be non-empty. |
| `color`   | `string`                                              | Required                           | Non-empty color string. Validation does not check CSS color syntax.                                                                    |
| `opacity` | `number`                                              | `0.2` for filled; `1` for outlined | Value from zero to one, applied to fill or border at rendering time.                                                                   |
| `type`    | `"filled"` or `"outlined"`                            | `"filled"`                         | Fill behind track data or transparent interior with a two-unit SVG border above track data.                                            |
| `hidden`  | `boolean`                                             | `false`                            | When true, the highlight stays in the store but is not drawn or exported. Its `opacity` and `type` are kept for showing it again.      |

Highlights are validated independently of the assembly: their chromosome membership and bounds are not normalized against it. Rendering clips them to the track area and shows chromosome-scoped entries only on the matching chromosome. Highlights follow the genomic coordinates during pan and zoom. Missing `name`, `type`, `opacity`, and `hidden` stay optional in stored entries; rendering applies their defaults. To hide a highlight without losing its style, set `hidden: true` with `updateHighlight` rather than setting its opacity to zero.

### Highlight actions

`addHighlight(highlight: Highlight): BrowserHighlightMutationResult` validates and appends an entry. `BrowserHighlightMutationResult` is `{ ok: true }` or the shared [mutation failure shape](trackStore.md#mutation-results) with code `INVALID_HIGHLIGHT`, `HIGHLIGHT_NOT_FOUND`, or `DUPLICATE_HIGHLIGHT_ID`; `addHighlight` returns only `INVALID_HIGHLIGHT`. An already-present ID is a successful no-op after validation; invalid input returns a failure without changing state. Initial `highlights` are individually validated, but construction does not deduplicate their IDs, so provide unique initial IDs.

`updateHighlight(id: string, highlight: Highlight): BrowserHighlightMutationResult` validates `highlight` and replaces the first entry with ID `id` in place, keeping its position. The replacement may change the ID; to rename a highlight while keeping its ID, change only `name`. It returns `HIGHLIGHT_NOT_FOUND` when no entry has ID `id`, `DUPLICATE_HIGHLIGHT_ID` when another entry already has the new ID, and `INVALID_HIGHLIGHT` for invalid input; every failure leaves state unchanged.

`updateHighlights(highlights: readonly Highlight[]): BrowserHighlightMutationResult` validates every entry, then replaces the first existing entry with each entry's ID in one update, keeping positions. It cannot change IDs; use `updateHighlight` for that. It returns `INVALID_HIGHLIGHT` for invalid input, `DUPLICATE_HIGHLIGHT_ID` when `highlights` repeats an ID, and `HIGHLIGHT_NOT_FOUND` when an ID is not in the store; every failure leaves state unchanged. An empty list succeeds without changing state.

`removeHighlight(id: string): void` removes all entries matching that ID; a missing ID is a no-op.

`removeHighlights(ids: readonly string[]): void` removes all entries matching any of `ids` in one update; when none match, it leaves state unchanged and does not notify subscribers.

`clearHighlights(): void` removes every highlight in one update; when there are none, it leaves state unchanged and does not notify subscribers.

```ts
useBrowserStore.getState().addHighlight({
  id: "candidate",
  region: { chromosome: "chr2", start: 2_020_000, end: 2_030_000 },
  color: "#3366cc",
  type: "outlined",
});

useBrowserStore.getState().updateHighlight("candidate", {
  id: "candidate",
  name: "Candidate enhancer",
  region: { chromosome: "chr2", start: 2_020_000, end: 2_030_000 },
  color: "#3366cc",
  type: "outlined",
  hidden: true,
});

// Recolor several highlights in one update.
const { highlights, updateHighlights } = useBrowserStore.getState();
updateHighlights(
  highlights
    .filter((highlight) => highlight.type === "outlined")
    .map((highlight) => ({ ...highlight, color: "#d93025" })),
);

useBrowserStore.getState().removeHighlight("candidate");

useBrowserStore.getState().removeHighlights(["enhancer", "promoter"]);

useBrowserStore.getState().clearHighlights();
```

To add a filled highlight, omit `type` or use `"filled"`. Selection-created highlights use the active selection style, whose initial opacity is `0.25`, rather than the generic filled-highlight rendering default, and are named with `createHighlightId`.

### createHighlightId

`createHighlightId(region: GenomicRegion, highlights: readonly Highlight[]): string` names a highlight by its region in the one-based display form of [`formatDisplayRegion`](../02-assembliesAndRegions/regions.md#display-regions), such as `chr1:126-175`. When a highlight in `highlights` already has that ID or name, it appends ` (2)`, ` (3)`, and so on. Pass the store's highlights to get an ID that `addHighlight` will accept as new, or a default name that no other highlight shows.

```ts
const { highlights, addHighlight } = useBrowserStore.getState();
const region = { chromosome: "chr2", start: 2_020_000, end: 2_030_000 };
addHighlight({ id: createHighlightId(region, highlights), region, color: "#3366cc" });
```

See [this reference area](README.md) or the [complete export index](../README.md#public-export-index) for related APIs.
