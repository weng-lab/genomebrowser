# Group tracks into track sets

Use a track set to move, show, hide, and configure related tracks together. Each child keeps its data source, renderer, tooltip, and settings. A set can contain different track types, such as two BigWigs and one BigBed.

This guide assumes the [first browser setup](../01-gettingStarted/01-firstBrowser.md), including the installed core and first-party tracks packages. The example uses hg38 files and keeps the ruler outside the set.

## Start with a configured set

Replace the three URL placeholders with browser-accessible hg38 files that support cross-origin byte-range requests. Create the stores once at module scope for a shared application browser. For independent mounted browsers, use a lazy initializer as described in [state and browser lifetime](stateAndLifetime.md).

```tsx
import { GenomeBrowser, createBrowserStore, createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr12", start: 53_356_197, end: 53_431_525 },
});

const useTrackStore = createTrackStore({
  modules: [rulerModule, bigWigModule, bigBedModule],
  pinnedTrackIds: ["ruler"],
  tracks: [
    rulerModule.create({
      base: { id: "ruler", title: "Coordinates" },
      config: {},
    }),
    bigWigModule.create({
      base: { id: "h3k27ac", title: "H3K27ac", color: "#ffcc00" },
      config: { url: "YOUR_H3K27AC_BIGWIG_URL" },
    }),
    bigWigModule.create({
      base: { id: "h3k4me3", title: "H3K4me3", color: "#ff0000" },
      config: { url: "YOUR_H3K4ME3_BIGWIG_URL" },
    }),
    bigBedModule.create({
      base: { id: "ccres", title: "cCREs" },
      config: { url: "YOUR_CCRE_BIGBED_URL" },
    }),
  ],
  trackSets: [
    {
      id: "regulatory",
      title: "Regulatory data",
      trackIds: ["h3k27ac", "h3k4me3", "ccres"],
    },
  ],
});

export function Browser() {
  return (
    <div style={{ width: "100%", minWidth: 0 }}>
      <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} />
    </div>
  );
}
```

The example's internal start is zero-based; the displayed region is `chr12:53,356,198-53,431,525`. The ruler stays pinned above three grouped rows. A narrow left bracket spans the children without adding a full-width parent row. Hover or focus the bracket to read the set title.

Core supplies the bracket, drag behavior, and built-in MUI settings window. No track-set module or settings-component prop is needed. The host's MUI theme styles the controls; each track's configuration controls its scientific colors.

## Create and arrange sets by dragging

Start a drag anywhere on an unpinned track's left control bar, including its icons or dots. Click an icon or the dots to use its action. Hover over the middle half of another standalone track to outline both tracks and show `Create track set with <title>`. Release to create a set with the target first and dragged track second. Its generated title is `Track set N`; a host control can rename it through `updateTrackSet(id, { title })`.

Move toward the target's top or bottom quarter to switch to an insertion line and `Move track here`. The preview changes as the pointer moves; nothing is committed until release. This works when the browser has no existing sets.

Inside the current set, dragging only reorders children, including at its exact top and bottom boundaries. To leave, move outside those bounds and release at `Move out of track set`. To join a different set, release at `Move to track set: <title>`. Drag the bracket to move the whole set while keeping its children together.

See the [drag scenario table](../03-reference/01-browserSetup/trackSets.md#dragging-and-membership) for edge targets, hidden sets, restrictions, and cancellation. A child leaving a two-track set automatically makes the remaining child visible as a standalone track.

## Configure the parent and its children

Click the bracket's dots, then Settings. The window applies changes live:

- `Show track set` hides or shows the parent without changing each child's checkbox.
- `Allow moving tracks into or out of this set` controls membership transfers.
- `Display all children` offers only modes supported by every child. `Mixed` describes different current modes and disappears when all children share one mode.
- Each child's checkbox controls its independent visibility. Expand the child to edit its regular settings. Same-type batch updates from these forms are scoped to this set.
- `Remove track set` removes the parent and keeps its child tracks.

Showing a parent restores only children whose own checkboxes are enabled. Hiding it pauses new data requests and aborts pending requests; showing it reuses compatible cached results. Removing the parent leaves only the children's independent visibility settings in effect.

The dots popup also offers adjacent Move up/Move down actions. Right-click the bracket for the complete menu, including pin and show/hide actions. Pinning makes the whole set stationary; it must be unpinned before moving or changing membership. Individual track arrows move a child to the top or bottom of its current set.

## Keep membership fixed

For a curated set, add `allowTrackTransfer: false` to its initial definition. This prevents tracks from entering or leaving while allowing internal reordering and movement of the whole unpinned set. Both source and destination must permit a transfer. The settings switch can re-enable it.

The following imperative example runs outside React, using the store above:

```ts
const result = useTrackStore.getState().updateTrackSet("regulatory", {
  allowTrackTransfer: false,
});
if (!result.ok) console.error(result.error);
```

This switch controls transfers rather than deletion: users can still remove a child or remove the parent. See [track-set actions](../03-reference/01-browserSetup/trackSets.md#actions) for the full contract and mutation results.

## Save and restore a browsing setup

Core keeps runtime state in the host-owned track store. An embedding that persists browsing setups must save ordered track configuration, `trackSets`, `hiddenTrackIds`, and `pinnedTrackIds` along with its browser state. Recreate tracks through their registered modules, then supply the saved membership and visibility fields to `createTrackStore`.

Save serializable configuration rather than the entire Zustand state, module registry, callbacks, fetched data, or resources. Restore interaction callbacks through the host application. `trackSets` alone does not contain the tracks' data URLs or settings.

Membership reductions automatically remove empty parents and show a single remaining child from a previously larger set as a standalone track. Save the resulting state after the operation; do not recreate the old parent from an earlier snapshot. Reordering within a set preserves its membership. Explicitly initialized single-child sets remain valid.

## Supported scope

Sets have one level of membership and keep child plots separate. They do not merge files, overlay signals, establish a shared numerical scale, or inherit arbitrary configuration. Track collections remain catalogs for choosing tracks. A collection's visual grouping does not itself create runtime track sets.

Image downloads include visible child plots and titles, excluding brackets and controls. For public types, movement examples, errors, and keyboard alternatives, see the [track-set reference](../03-reference/01-browserSetup/trackSets.md).

Return to [Guides](README.md).
