# TrackSelect

`TrackSelect` lets users browse one or more track collections and commit a selection to a runtime track store. Use it with `GenomeBrowser` when your application needs a collection-driven track picker rather than a fixed list of tracks.

## Usage

Create the track store and collection outside React rendering. In a browser integration, pass the same store hook to `TrackSelect` and `GenomeBrowser`.

```tsx
import { useState } from "react";
import { TrackSelect } from "@weng-lab/genomebrowser-ui";
import type { TrackCollection } from "@weng-lab/genomebrowser";
import { createTrackStore } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";

const useTrackStore = createTrackStore({
  modules: [bigWigModule],
});

const trackCollections = [
  {
    version: 1,
    assembly: "hg38",
    id: "signals",
    label: "Signal tracks",
    tracks: [
      {
        base: {
          id: "example-signal",
          title: "Example signal",
        },
        type: "bigwig",
        config: { url: "YOUR_URL_HERE" },
        metadata: {},
      },
    ],
  },
] satisfies TrackCollection[];

export function TrackPicker() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Choose tracks
      </button>

      <TrackSelect
        open={open}
        onClose={() => setOpen(false)}
        trackCollections={trackCollections}
        useTrackStore={useTrackStore}
      />
    </>
  );
}
```

With one collection, the dialog opens directly on its detail screen; with multiple collections, it opens on the collection list. The grid shows each track's title and a column for each metadata field, and opens grouped by the collection's `grouping`. People change the grouping with the Group by field above the grid or from a column's menu; changing it resets the grid's filters, sorting, column choices, and expanded groups, but not the selection. A track is grouped by the grouping fields it has, skipping any it lacks. Group checkboxes select or deselect all selectable descendants. Only track IDs enter the selection, not group IDs.

The collection's current grouping determines the order of newly added tracks. At each level, tracks with none of the remaining grouping fields come first, then groups in the order their values first appear in the collection. Tracks within each final group retain collection order. Changing the grouping can therefore change the insertion order on Submit.

The host controls the dialog through `open` and `onClose`. Browsing and selection changes remain a draft until the user submits them.

See [Choose tracks from collections](../../02-guides/trackSelection.md) for a complete example in which `TrackSelect` and `GenomeBrowser` share the store.

### Choose JSON or TypeScript collections

Use JSON for static, data-owned collections that benefit from schema-backed editor completion and validation. Use TypeScript when collection entries come from application data or shared constants. For example, you can replace the inline tracks above with generated entries:

```ts
const generatedCollection = {
  ...trackCollections[0],
  tracks: datasets.map((dataset) => ({
    base: {
      id: dataset.id,
      title: dataset.label,
    },
    type: "bigwig",
    config: { url: dataset.url },
    metadata: {},
  })),
} satisfies TrackCollection;
```

The `satisfies` check catches structural TypeScript errors without changing the inferred value type. `TrackSelect` validates both JSON and TypeScript collection values against the track-store registry at runtime.

## Examples

### Set initial and reset selections

Use collection-qualified IDs in the form `${collectionId}::${trackId}`. `initialTrackIds` sets the initial collection selection. `defaultTrackIds` defines the draft selection restored by Reset.

```tsx
<TrackSelect
  open={open}
  onClose={() => setOpen(false)}
  trackCollections={trackCollections}
  useTrackStore={useTrackStore}
  initialTrackIds={savedTrackIds}
  defaultTrackIds={["signals::example-signal"]}
/>
```

On mount, TrackSelect applies `initialTrackIds` to the store, or `defaultTrackIds` if `initialTrackIds` is absent. This runs even when `open` is `false`. An explicit empty initial selection removes all tracks represented by the supplied collections. Leaving both props `undefined` preserves the initial store.

TrackSelect reapplies the initial selection when any of these inputs change:

- The store passed as `useTrackStore`.
- Collection or track IDs.
- The initial selection IDs, taken from `initialTrackIds` when supplied and otherwise from `defaultTrackIds`.
- `maxTracks`.

Ordinary updates to the same store do not reapply the initial selection. Unmounting and remounting TrackSelect applies it again.

Reset restores `defaultTrackIds` in the draft, or clears collection tracks from the draft when defaults are absent. Submit applies that draft to the store. Changing only `defaultTrackIds` while `initialTrackIds` is supplied changes the Reset target without updating the store.

TrackSelect preserves non-collection tracks first in their existing order, followed by initialized collection tracks in the supplied ID order. Collection tracks added or reused during initialization or Submit always use `source: "host"`. First-party settings visibly disable their data-source URL inputs while title, display, color, height, and unrelated module settings remain editable. Tracks created directly through a module use `source: "user"` unless the caller supplies another source.

### Persist submitted selections

`onCommittedTrackIds` runs after the store accepts Submit. It receives the complete ordered collection selection and excludes tracks outside the supplied collections.

```tsx
<TrackSelect
  open={open}
  onClose={() => setOpen(false)}
  trackCollections={trackCollections}
  useTrackStore={useTrackStore}
  onCommittedTrackIds={(trackIds) => {
    sessionStorage.setItem("selectedTracks", JSON.stringify(trackIds));
  }}
/>
```

The callback does not run for initialization, draft actions, Cancel, or failed submissions. Storage access, parsing, and invalid-data handling remain application responsibilities.

### Customize collection columns

Use `columnOverrides` for host-specific MUI Data Grid behavior. Overrides are keyed first by collection ID and then by field. `withValueMarkers` adds a visual marker while preserving the formatted text value.

```tsx
import { TrackSelect, withValueMarkers } from "@weng-lab/genomebrowser-ui";

<TrackSelect
  open={open}
  onClose={() => setOpen(false)}
  trackCollections={trackCollections}
  useTrackStore={useTrackStore}
  columnOverrides={{
    signals: {
      assay: withValueMarkers({
        "ATAC-seq": "#02c7b9",
        "RNA-seq": { color: "#00aa00" },
      }),
      biosample: { width: 220 },
    },
  }}
/>;
```

See [Column customization](columnCustomization.md) for override merging and the marker helper contract.

### Attach track interactions

Pass `resolveTrackInteraction` when collection-created tracks need host callbacks. The resolver receives the owning collection ID, qualified track ID, and parsed authored track when initialization or Submit updates selected collection tracks in the store. It is not called while users browse or edit the draft.

The returned callbacks later receive the renderer item, current runtime context, and collection context. Keep collection JSON data-only and use the resolver to attach application behavior. See [Track interactions](../../02-guides/trackInteractions.md) for a complete typed example.

See [Track interactions](trackInteractions.md) for resolver timing, callback types, and replacement semantics.

## API

### TrackSelectProps

| Prop                      | Type                                    | Default          | Description                                                                                                                                                       |
| ------------------------- | --------------------------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open`                    | `boolean`                               | Required         | Controls whether the dialog is open.                                                                                                                              |
| `onClose`                 | `() => void`                            | Required         | Runs after Cancel, the close button, a normal MUI dialog dismissal, or a successful Submit. The host must update `open`.                                          |
| `trackCollections`        | `unknown[]`                             | Required         | Supplies collections to validate against the track-store registry. Keep the array identity stable to avoid reparsing unchanged collections.                       |
| `useTrackStore`           | `TrackStoreInstance`                    | Required         | Provides the runtime track store and module registry used for validation, initialization, and submission. Pass the same hook used by `GenomeBrowser`.             |
| `title`                   | `string`                                | `"Track Select"` | Sets the visible dialog title.                                                                                                                                    |
| `maxTracks`               | `number`                                | `50`             | Limits the total draft selection across all supplied collections. It does not count tracks outside those collections.                                             |
| `initialTrackIds`         | `readonly string[]`                     | `undefined`      | Sets the ordered collection selection during initialization. It takes precedence over `defaultTrackIds` but does not change the Reset target.                     |
| `defaultTrackIds`         | `readonly string[]`                     | `undefined`      | Sets the ordered collection selection used for initialization when `initialTrackIds` is absent and restored by Reset. Without it, Reset clears collection tracks. |
| `onCommittedTrackIds`     | `(trackIds: readonly string[]) => void` | `undefined`      | Runs after a successful Submit with all selected collection-qualified IDs in browser order.                                                                       |
| `columnOverrides`         | `TrackSelectColumnOverrides`            | `undefined`      | Applies host-only MUI Data Grid column options by collection ID and field. The `field` option cannot be overridden.                                               |
| `resolveTrackInteraction` | `TrackSelectInteractionResolver`        | `undefined`      | Resolves application callbacks for selected collection tracks when initialization or Submit updates selected collection tracks in the store.                      |

### Dialog actions

Clear and Reset change only the draft; Submit applies it to the store.

- **Clear** confirms before clearing the active collection on a detail screen or all collections on the collection-list screen.
- **Reset** confirms before restoring `defaultTrackIds` in their supplied order. Without defaults, it clears collection tracks. It never changes tracks outside the collections.
- **Cancel**, the close button, and normal dialog dismissal discard the current draft and call `onClose`.
- **Submit** creates additions through the track-store registry and applies collection additions and removals as one store update. A successful Submit calls `onCommittedTrackIds`, then `onClose`. If the commit callback throws, `onClose` still runs; the accepted store update is not rolled back.

If track creation, interaction validation, or the store update fails, the store remains unchanged and the dialog stays open with an error.

### Collections

Collections use the `TrackCollection` format exported by `@weng-lab/genomebrowser`. Each supplies an assembly identifier, an ID, and tracks with module types, base options, and config. Optional metadata supplies grid columns, and an optional `grouping` sets how the collection opens. `validateTrackCollection` and `generateTrackCollectionJsonSchema` from core use the registered modules to validate this data and generate editor schemas.

TrackSelect displays each collection's assembly identifier. It uses `label ?? id` as the collection name, and opens a collection ungrouped when it has no `grouping`. The Group by field appears only when the collection's tracks have metadata. Each collection keeps its own grouping while the dialog is open; a changed `grouping` in the collection data applies the next time the dialog opens. If you replace a collection while the dialog is open and its tracks lose a grouping field, that field leaves the grouping. Assembly matching and filtering are application responsibilities; TrackSelect does not select or change the browser assembly.

### Qualified track IDs and ownership

The public qualified ID format is `${collectionId}::${trackId}`. Use it in `initialTrackIds`, `defaultTrackIds`, and values received by `onCommittedTrackIds`. Duplicate IDs, unknown IDs, and initialization lists longer than `maxTracks` are rejected.

TrackSelect treats any store track whose ID matches a supplied collection entry as collection-owned. Initialization and Submit set both new and reused collection tracks to `source: "host"`, regardless of their previous source. Give fixed or non-collection tracks IDs outside that reserved set. If application code inserts a different track with a reserved ID, initialization or Submit may reuse or remove it when applying the selection.

## Accessibility

- TrackSelect renders a MUI modal dialog and inherits its focus management and Escape-key dismissal behavior. The host must close the controlled dialog when `onClose` runs.
- The close icon button has the accessible name `Close track select`. Clear, Reset, Cancel, Submit, and collection navigation use text-labeled buttons.
- Removing a selected node uses an accessible name in the form `Remove {track label}`.
- Collection selection and the Group by field use MUI X Data Grid Premium, MUI Autocomplete, and MUI X Tree View keyboard and focus behavior.
- Markers created by `withValueMarkers` are hidden from assistive technology; the formatted text remains available. If you replace `renderCell`, you are responsible for preserving an accessible text equivalent and keyboard behavior.
- MUI associates the visible `title` with the dialog as its accessible name. The Group by field is labeled `Group by`.

## Notes

### Selection and validation constraints

- `maxTracks` counts selected collection entries across all supplied collections, not unrelated store tracks. Attempts to increase the draft past the limit open a limit dialog; removing selections remains possible.
- Collection IDs must be unique in `trackCollections`, and track IDs must be unique within a collection. The same authored track ID may appear in different collections because TrackSelect qualifies it with the collection ID.
- TrackSelect validates collections against the registry before rendering dialog content. Unknown track types, unsupported properties, invalid module config, and grouping fields that no track has in its metadata fail validation.
- Use the same module set for the track store, JSON Schema generation, and standalone validation. A collection generated for one registry can fail against another.
- Keep `trackCollections` stable. Recreating the array causes unchanged collections to be parsed again and reapplies the initial selection if collection or track IDs also change.

### Theme and licensing

TrackSelect uses the host application's MUI theme and needs no package-specific stylesheet or provider. It uses MUI X Premium components; the host must configure its own MUI X Premium license before rendering the component.

### Troubleshooting

See [UI troubleshooting](../../04-troubleshooting.md) for collection validation, selection limits, submission errors, and unexpected ordering.

## Related reference

[Back to track selection](README.md) · [UI API reference](../README.md)
