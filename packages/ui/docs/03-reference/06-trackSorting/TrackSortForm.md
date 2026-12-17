# TrackSortForm

`TrackSortForm` is the form inside [`TrackSortDialog`](TrackSortDialog.md), for applications that place it in their own panel or dialog. People add sort options, drag them into priority order, and choose a direction for each. The numbered preview follows both the draft sort and changes to track titles and values in the store. Only **Apply order** reorders the tracks. Pass the same track store instance used by `GenomeBrowser`.

## Usage

```tsx
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { TrackSortForm, type TrackSortOption } from "@weng-lab/genomebrowser-ui";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr12", start: 53_372_922, end: 53_423_700 },
});

const useTrackStore = createTrackStore({ modules: [] });

const sortOptions: TrackSortOption[] = [
  { id: "sample", label: "Sample ID", value: (track) => track.metadata?.["Sample ID"] },
  { id: "assay", label: "Assay", value: (track) => track.metadata?.Assay },
];

export function BrowserWithSortPanel() {
  return (
    <div style={{ display: "flex", gap: 16 }}>
      <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />
      <aside style={{ width: 360 }}>
        <TrackSortForm trackStore={useTrackStore} options={sortOptions} />
      </aside>
    </div>
  );
}
```

The form stays in place after **Apply order**, so people can see the new order beside it, change the sort, and apply it again. It shows **Order applied.** until the sort changes or the tracks first move by other means, such as a drag in the browser, a track added or removed, or another sort; moving them back to the applied order does not show it again.

## Examples

### Start from the last applied sort

The form reads `defaultSort` once, when it mounts. To start each showing from the last applied sort, keep it with `onApplied` in a component that outlives the form, as `TrackSortDialog` does:

```tsx
import { useState } from "react";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import {
  TrackSortForm,
  type TrackSortLevel,
  type TrackSortOption,
} from "@weng-lab/genomebrowser-ui";

type SortPanelProps = {
  trackStore: TrackStoreInstance;
  options: readonly TrackSortOption[];
};

export function SortPanel({ trackStore, options }: SortPanelProps) {
  const [open, setOpen] = useState(false);
  // Outlives the form, which unmounts while closed.
  const [applied, setApplied] = useState<readonly TrackSortLevel[]>([]);

  if (!open) return <button onClick={() => setOpen(true)}>Sort tracks</button>;
  return (
    <TrackSortForm
      trackStore={trackStore}
      options={options}
      defaultSort={applied}
      onApplied={(sort) => {
        setApplied(sort);
        setOpen(false);
      }}
      onCancel={() => setOpen(false)}
    />
  );
}
```

## API

### TrackSortFormProps

| Prop             | Type                                        | Default  | Description                                                                                                                                           |
| ---------------- | ------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trackStore`     | `TrackStoreInstance`                        | Required | Track store whose tracks the form follows and reorders.                                                                                               |
| `options`        | `readonly TrackSortOption[]`                | Required | The options people can add to the sort, listed in this order. See [`TrackSortOption`](TrackSortDialog.md#tracksortoption).                            |
| `defaultSort`    | `readonly TrackSortLevel[]`                 | `[]`     | The sort the form starts with. Read once, when the form mounts; levels whose option is not in `options` are left out.                                 |
| `onChange`       | `(sort: readonly TrackSortLevel[]) => void` | None     | Called when the user changes the sort, before it is applied, with its levels. Not called when a level leaves because its option is no longer offered. |
| `onApplied`      | `(sort: readonly TrackSortLevel[]) => void` | None     | Called after **Apply order** reorders the tracks, with the levels it sorted by.                                                                       |
| `onCancel`       | `() => void`                                | None     | Shows a **Cancel** button that calls it. Without it, the form has no Cancel button.                                                                   |
| `onMovingChange` | `(moving: boolean) => void`                 | None     | Called when a row starts or stops moving. Escape cancels a move, so a dialog can keep Escape from closing it meanwhile.                               |

### TrackSortLevel

One level of a sort, naming its option by ID so it can be kept while the option objects change.

| Field       | Type                 | Description                                                            |
| ----------- | -------------------- | ---------------------------------------------------------------------- |
| `id`        | `string`             | The `id` of a [`TrackSortOption`](TrackSortDialog.md#tracksortoption). |
| `direction` | `TrackSortDirection` | `"ascending"` or `"descending"`.                                       |

The list, directions, kinds of value, and ordering behave as in [`TrackSortDialog`](TrackSortDialog.md#behavior). The kinds of value follow the store's tracks while the form shows, and a level leaves the sort once `options` stops offering its option. **Apply order** sorts with [`applyTrackSort`](TrackSortDialog.md#applytracksort). When `reorderTracks` refuses the order with `INVALID_TRACK_ORDER`, the form shows the store's error instead of **Order applied.** and does not call `onApplied`.

## Accessibility

The "Track order preview" list accepts keyboard focus for scrolling. Long titles wrap within the panel.

The form's controls are the dialog's: a labeled "Add sort option" combobox, a direction button group named after each option, a remove button named "Remove" followed by the option label, and keyboard moves in the "Sort priority" list. Removing an option moves focus to the next option's remove button, or the previous one's for the last option, or the picker once none are left. The picker stays focusable, read-only, once every option is added. The confirmation is announced as a status.

## Related reference

[Back to track sorting](README.md) · [UI API reference](../README.md)
