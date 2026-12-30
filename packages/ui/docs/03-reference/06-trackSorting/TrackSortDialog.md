# TrackSortDialog

`TrackSortDialog` lets people preview and apply a track order based on fields such as sample ID or assay. The top option sorts first and each option below it breaks ties. Pass the same track store instance used by `GenomeBrowser`. To show the same form in your own panel, use [`TrackSortForm`](TrackSortForm.md).

## Usage

```tsx
import { useState } from "react";
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { TrackSortDialog, type TrackSortOption } from "@weng-lab/genomebrowser-ui";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
});

const useTrackStore = createTrackStore({ modules: [] });

// Each option reads a field the application set when adding the track, such as
// metadata: { "Sample ID": "S12", Assay: "ChIP-seq" }.
const sortOptions: TrackSortOption[] = [
  { id: "sample", label: "Sample ID", value: (track) => track.metadata?.["Sample ID"] },
  { id: "assay", label: "Assay", value: (track) => track.metadata?.Assay },
];

export function BrowserWithTrackSorting() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Sort tracks
      </button>
      <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />
      <TrackSortDialog
        trackStore={useTrackStore}
        open={open}
        onClose={() => setOpen(false)}
        options={sortOptions}
      />
    </>
  );
}
```

`ControlToolbar` and `ManagementControls` provide a **Sort tracks** icon button through `onSortTracks`, so `onSortTracks={() => setOpen(true)}` can replace the button above.

## Examples

### How values order

Each option's `value` reads one value from a track: text, a number, `true` or `false`, or `null` or `undefined` when the track has none. `NaN`, such as a failed `parseFloat`, also counts as none. Values order by type:

- Numbers in numeric order.
- Text in natural order, ignoring case, so "rep2" comes before "rep10".
- `false` before `true`.

When one option returns values of different types, numbers come first, then text, then `true` and `false`. Tracks without a value go after the tracks with one, in their current order, in either direction.

Each unpinned standalone track or track set moves as one item. A set sorts by the first track in its current order, even when that track is hidden. Its children keep their order. For example, a set with Alpha followed by Zeta comes before standalone Beta when sorting by title ascending. A pinned track or set keeps its position.

### Read values from your own data

`value` can read anything about a track, not only its metadata. To sort by details your application keeps elsewhere, look them up by track ID:

```ts
const donors = new Map([["h3k27ac-k562", "D3"]]);

const byDonor: TrackSortOption = {
  id: "donor",
  label: "Donor",
  value: (track) => donors.get(track.base.id),
};
```

### Sort by a fixed order

To sort by a fixed order instead of alphabetically, return each value's rank. Numbers sort numerically, and a value without a rank sorts last:

```ts
const assayRank = new Map([
  ["ATAC", 0],
  ["RNA", 1],
  ["WGBS", 2],
]);

const byAssay: TrackSortOption = {
  id: "assay",
  label: "Assay",
  value: (track) => {
    const assay = track.metadata?.Assay;
    return typeof assay === "string" ? assayRank.get(assay) : undefined;
  },
};
```

## API

### TrackSortDialogProps

`TrackSortDialogProps` is exported from the package root.

| Prop         | Type                         | Default         | Description                                                                                   |
| ------------ | ---------------------------- | --------------- | --------------------------------------------------------------------------------------------- |
| `trackStore` | `TrackStoreInstance`         | Required        | Track store the dialog reads for the preview and reorders on Apply.                           |
| `open`       | `boolean`                    | Required        | Whether the dialog is open.                                                                   |
| `onClose`    | `() => void`                 | Required        | Called after the sort is applied and when the user cancels or requests that the dialog close. |
| `options`    | `readonly TrackSortOption[]` | Required        | The options people can add to the sort, listed in this order in the Add sort option field.    |
| `title`      | `string`                     | `"Sort Tracks"` | Dialog heading.                                                                               |

### TrackSortOption

`TrackSortOption` is exported from the package root.

| Field   | Type                                          | Description                                                                                                        |
| ------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`    | `string`                                      | Identifies the option. Must be unique among the dialog's options; the dialog remembers the applied priority by ID. |
| `label` | `string`                                      | Text shown in the Add sort option list and in the sort list.                                                       |
| `value` | `(track: AnyTrackInstance) => TrackSortValue` | Reads the value this option sorts a track by. See [How values order](#how-values-order).                           |

### TrackSortValue

`TrackSortValue` is exported from the package root. It's `string`, `number`, `boolean`, `null`, or `undefined`; `null`, `undefined`, and `NaN` mean the track has no value, and it sorts last.

### applyTrackSort

`applyTrackSort(trackStore, rules)` sorts the store's tracks once, as the dialog's **Apply order** does, and commits the order with `reorderTracks`. Use it to sort from somewhere other than the dialog, such as an agent command, so both give the same order.

```ts
import { applyTrackSort } from "@weng-lab/genomebrowser-ui";

const result = applyTrackSort(trackStore, [
  { option: byAssay, direction: "ascending" },
  { option: byDonor, direction: "descending" },
]);
```

The first rule orders the tracks, and each later rule breaks ties left by the rules before it, in its own direction. Tracks without a value for a rule go after the tracks with one in either direction, and tracks that tie on every rule keep their current order. Track sets move as described in [How values order](#how-values-order). The store's tracks are read when the function runs; tracks added later are not sorted until the next call. Returns `reorderTracks`' [mutation result](https://github.com/weng-lab/genomebrowser/blob/main/packages/core/docs/03-reference/01-browserSetup/trackStore.md#mutation-results).

### getTrackSortOrder

`getTrackSortOrder(state, rules)` returns the track IDs in the order `applyTrackSort` would commit for the same tracks and rules, without changing the store. Use it to show a sort before applying it, as a host's own track list can beside [`TrackSortForm`](TrackSortForm.md#show-the-order-in-your-own-track-list).

```ts
import { getTrackSortOrder } from "@weng-lab/genomebrowser-ui";

const { tracks, order, trackSets, pinnedTrackIds } = trackStore.getState();
const ids = getTrackSortOrder({ tracks, order, trackSets, pinnedTrackIds }, [
  { option: byAssay, direction: "ascending" },
]);
```

`state` holds the track store's `tracks`, `order`, `trackSets`, and `pinnedTrackIds`. Pinned tracks lead in their current order, and the rest sort as `applyTrackSort` describes. Returns every track ID in `order`, each once.

### TrackSortRule and TrackSortDirection

`TrackSortRule` and `TrackSortDirection` are exported from the package root. A rule is one level of a sort.

| Field       | Type                                                  | Description                                                                                                                    |
| ----------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `option`    | `TrackSortOption`                                     | The option whose value orders the tracks.                                                                                      |
| `direction` | `TrackSortDirection`: `"ascending"` or `"descending"` | `"descending"` reverses the order of the tracks that have a value, including the order of types; tracks without one stay last. |

## Behavior

The "Add sort option" search field lists the remaining options in the order of `options`, each with the kind of value it holds. Picking one adds it at the bottom of the priority list, sorting ascending. Each row has a direction choice and a remove button. Under its label, a row shows the kind of value, then "Primary sort" for the top row or "Tiebreaker" for the rest. Dragging a row stays within the list.

The kind of value comes from what `value` returns for the unpinned standalone tracks and the first child of each unpinned set, and follows the tracks while the dialog is open: **Text**, **Number**, or **True or false**. An option that returns more than one type shows **Mixed:** and the types, such as "Mixed: number and text". Tracks without a value don't count, so an option that none of them has a value for shows no kind. Each direction is named for what it does to that kind of value:

| Kind                | Ascending   | Descending  |
| ------------------- | ----------- | ----------- |
| Number              | Low to high | High to low |
| Text                | A to Z      | Z to A      |
| True or false       | False first | True first  |
| Mixed, or no values | Ascending   | Descending  |

With no options, **Current order** lists the track titles as they appear in the store and **Apply order** is disabled. Add an option to see **Order preview**. The numbered list updates as you add, remove, reorder, or reverse options. It includes hidden tracks, keeps each set's children together, and marks pinned tracks with a pin. Editing the sort leaves the store untouched.

**Apply order** uses [`applyTrackSort`](#applytracksort) to commit the previewed order and calls `onClose` once the store accepts it. When the store refuses it, the dialog stays open and shows why. Tracks added later keep their positions until the next Apply.

The dialog remembers the last applied sort, with each option's direction, while it stays mounted, and each opening starts from it. An applied option that is no longer in `options` is left out when the dialog opens, and the next Apply forgets it. **Cancel**, the close button, Escape, and clicking outside the dialog call `onClose` and discard unapplied changes. Escape during a move cancels the move and leaves the dialog open.

## Accessibility

The numbered list is named "Track order preview". Tab to the list to scroll through long previews with the keyboard.

The dialog uses MUI's modal focus and keyboard behavior, and the close button is named "Close track sorting". The "Add sort option" field is a labeled combobox. In each row, the direction choice is a button group named after the option, such as "Assay sort direction", whose buttons report the selected direction through `aria-pressed`; both directions keep their text labels, so the choice does not depend on color alone. Each row's remove button is named "Remove" followed by the option label. Rows in the "Sort priority" list are focusable. Press Space or Enter to pick up a row, the arrow keys to move it, Space or Enter to drop it, and Escape to cancel the move.

## Related reference

[Back to track sorting](README.md) · [ControlToolbar](../01-browserControls/ControlToolbar.md) · [UI API reference](../README.md)
