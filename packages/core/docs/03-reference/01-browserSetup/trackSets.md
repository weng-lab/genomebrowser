# Track sets

A track set is a one-level runtime parent for configured tracks. Each child retains its module, configuration, fetch resources, renderer, tooltip, and error boundary. The parent manages membership, order, and visibility without fetching or combining datasets.

For a complete two-BigWig/one-BigBed example, see [Group tracks into track sets](../../02-guides/trackSets.md).

## TrackSet and TrackSetInput

Import the public types from `@weng-lab/genomebrowser`. Pass `TrackSetInput` values to `createTrackStore({ trackSets })` or to the store's `createTrackSet` action.

| Field                | Input type          | Default                    | Description                                                                                 |
| -------------------- | ------------------- | -------------------------- | ------------------------------------------------------------------------------------------- |
| `id`                 | `string`            | Required                   | Nonempty ID, unique across tracks and track sets.                                           |
| `title`              | `string`            | Required                   | Trimmed, nonempty title shown in tooltips, menus, and settings.                             |
| `trackIds`           | `readonly string[]` | Required                   | Nonempty list of existing track IDs. A track can belong to only one set.                    |
| `visible`            | `boolean`           | `true`                     | Parent visibility, independent of each child's visibility.                                  |
| `allowTrackTransfer` | `boolean`           | Omitted, behaves as `true` | Permit individual tracks to enter or leave. Internal reordering does not change membership. |

`TrackSet` is the readonly resolved shape with a required `visible: boolean`; `allowTrackTransfer` remains optional. Nested sets, duplicate members, duplicate set IDs, and missing child IDs are rejected. Child order follows the store's track order rather than the membership array. Creation and pinning keep a set's children contiguous.

## Create a set

After adding the child tracks, group them through the store. This imperative example runs outside React and assumes `useTrackStore` already contains the named tracks:

```ts
import type { TrackSetInput } from "@weng-lab/genomebrowser";

const regulatory: TrackSetInput = {
  id: "regulatory",
  title: "Regulatory data",
  trackIds: ["signal-one", "signal-two", "annotations"],
};
const result = useTrackStore.getState().createTrackSet(regulatory);
if (!result.ok) console.error(result.error);
```

Inside React, select actions and displayed values through the bound store hook. See [state and action access](../../01-gettingStarted/01-firstBrowser.md#access-browser-state-and-actions).

## Actions

All actions return the store's [TrackMutationResult](trackStore.md#mutation-results). A failed mutation leaves state unchanged. Store construction throws for invalid initial membership.

| Action                                                          | Behavior                                                                                                                                           |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createTrackSet(input)`                                         | Validate membership and keep existing child tracks together.                                                                                       |
| `updateTrackSet(id, { title?, visible?, allowTrackTransfer? })` | Rename, show/hide, or control transfers without changing membership or child configuration.                                                        |
| `setTrackVisibility(trackId, visible)`                          | Set independent child visibility; also works for standalone tracks.                                                                                |
| `updateTrackSetDisplay(id, display)`                            | Validate the display against every child, then commit all changes atomically.                                                                      |
| `moveTrackItem(source, destination)`                            | Reorder or transfer a track, move a whole set, or create a pair. See [placement](#movetrackitem-trackmovesource-and-trackmovedestination).         |
| `moveTrackSet(id, direction)`                                   | Move past the adjacent set or standalone track with `"up"` or `"down"`. At a boundary, succeed without moving. Pinned sets must be unpinned first. |
| `sortTrackSet(id, rules)`                                       | Apply ordered [sort rules](#sort-tracks-within-a-set) to the set's children. The set keeps its position. Unpin the set before sorting.             |
| `ungroupTrackSet(id)`                                           | Remove the parent and show each child as a standalone track. Keep their configuration, order, and pins.                                            |

`INVALID_TRACK_SET` reports invalid parent metadata, conflicting IDs, duplicate membership, or unsupported nesting. `TRACK_SET_NOT_FOUND` reports an unknown parent. `TRACK_NOT_FOUND` reports a missing child or insertion anchor. `INVALID_TRACK_ORDER` reports an anchor outside its specified destination set or an order that splits set members. `INTERACTION_BLOCKED` reports a prohibited membership transfer or pinned placement. Display changes can also return module validation failures.

## Visibility, pinning, and membership reduction

A child renders only when its parent is visible and its ID is absent from `hiddenTrackIds`. Showing a parent does not enable independently hidden children. Hiding a parent suppresses new fetch demand, aborts pending requests, and ignores late results. Successful data and resources remain cached while the tracks exist; showing a child reuses compatible results or fetches for current demand. One child's error does not replace healthy siblings.

Removing or moving members prunes membership. If a previously larger set is reduced to one child, the parent is automatically removed and the survivor becomes visible as a standalone track in place, with its configuration and pin priority preserved. Empty parents are removed too. This also applies to reductions through `setTracks` and `applyTrackChanges`. Internal reordering does not ungroup a set, and explicitly created or restored single-child sets remain valid.

Pinning any child makes its entire set a pinned block. The browser's pin toggle pins/unpins all children while preserving other pins. Pinned tracks and sets cannot move or change membership; tracks cannot enter pinned sets or move above pinned blocks. Unpin before rearranging.

## Read the current order as blocks

Import `getTrackBlocks` from `@weng-lab/genomebrowser` and pass the track store's current state. It returns one `TrackBlock` per standalone track or set, in display order. Each block contains its `id`, its ordered `trackIds`, its effective `pinned` flag, and `trackSet` for a grouped block. Any pinned member pins the whole block. Hidden tracks remain in the result.

The `TrackSetOrder` input contains `order`, `trackSets`, and `pinnedTrackIds`. This supports consumers that need to compute an order without splitting sets. Flatten the resulting block order to track IDs before calling [reorderTracks](trackStore.md#reordertracks).

## Server-side track order

Import `getTrackBlocks`, `getTrackSortFields`, `sortTrackItems`, and `retainTrackMembership` from `@weng-lab/genomebrowser/track-order` to work with saved state without loading React. These functions leave their inputs unchanged.

- `getTrackSortFields(tracks)` returns sort options for title, track type, and each metadata field present in the tracks.
- `sortTrackItems(items, rules, getTrack)` returns a new array sorted by the [rules](#sort-tracks-within-a-set) in priority order. Supply a function that returns the track representing each item. For track blocks, choose one child to provide the sort values. Ties keep their input order and missing values sort last in either direction.
- `retainTrackMembership(tracks, membership)` takes the remaining tracks and an object containing `trackSets`, `hiddenTrackIds`, and `pinnedTrackIds`. It returns those three fields with deleted tracks removed from sets and hidden IDs. It drops empty sets and [ungroups sets reduced to one child](#visibility-pinning-and-membership-reduction). Pins can reserve IDs for absent tracks.

## Settings UI

`GenomeBrowser` supplies a MUI settings window and controls without an extra settings-component prop. A thin bracket in a 16-unit left gutter spans each set; expanded sets add no full-width parent row or always-visible name. Hover or focus reveals the title. Click the bracket's dots for Settings and adjacent Move up/Move down actions. Right-click the bracket for the complete menu, including pin and show/hide actions.

The settings window applies changes live. When the parent is hidden, child checkboxes specify which tracks will appear when you turn on **Show track set**. It offers `Show track set`, `Allow moving tracks into or out of this set`, independent child checkboxes, and expandable regular child settings. Same-type batch updates through [TrackSettingsPanel](../03-trackDefinition/trackSettings.md#tracksettingspanel) are scoped to the set. Rename the parent through `updateTrackSet`; the built-in form has no title field.

`Display all children` lists only the intersection of supported display modes. A disabled `Mixed` value appears only when the current child modes differ. With no common mode, the control is disabled. `Remove track set` makes its children visible as standalone tracks and closes the window. Removing the open parent through another control or the store API also closes its settings. Creating a new set later does not reopen that window, even if `createTrackSet` reuses the removed set's ID.

With [`trackSetSettings`](GenomeBrowser.md#track-set-settings), the browser opens no window, so closing the settings is the host's job: remove the set's container when the set is removed. A set that grouping creates gets a random ID that is never one in use, so it never takes the ID of a set removed before it, even when another window syncing the same tracks removes one set and creates another in one update. If the host creates sets with its own IDs through `createTrackSet` and reuses one, watch the track store, since one update can remove a set and create another with its ID.

The window uses a compact, viewport-constrained layout with a draggable Configure header, close icon, and scrollable body. Escape closes it and restores focus to its connected opener. The browser remains accessible while it is open. Gutter colors, menus, and settings inherit the host's MUI theme; scientific colors come from track configuration. Core installs no theme provider or global reset.

Hidden sets retain a compact marker whose arrow shows them again. A visible set with all children independently hidden retains its menu so settings can enable a child. Reordering, pinning, removing a set, and changing its transfer lock are disabled while interactions are blocked. Parent and child visibility controls remain available so you can pause pending requests.

## Sort tracks within a set

In the set's settings window, under **Tracks**, choose **Sort by**, choose a **Direction**, and click **Sort tracks in set**. The available fields are title, track type, and metadata on the children. Hidden children are included. Ties retain their current order and missing values are last in either direction. The sort works with transfers locked. Unpin the set before sorting.

To sort programmatically, get the available `TrackSortOption` values with `getTrackSortFields(children)`, then pass one or more `TrackSortRule` values to `sortTrackSet`. Each rule combines an option with `"ascending"` or `"descending"`. Rules take precedence in array order.

## Dragging and membership

Drag a track from anywhere on its left control bar, including its action icons or dots. Drag the parent bracket to move the whole set. A drop preview appears over a valid target after more than five logical SVG units of vertical travel. Releasing an action icon or the dots within five units of the starting point activates that control. A drop changes order or membership only on release.

| Drag target                                                            | Preview                                                                  | Result on release                                                                               |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Middle half of another standalone track                                | Both rows outlined; `Create track set with <title>`                      | New set, target first and dragged track second. Generated ID is unique; title is `Track set N`. |
| Top/bottom quarter of a standalone track, or a root insertion position | `Move track here` for a standalone source                                | Reorder without creating a parent, including when no sets exist.                                |
| Any position inside the current set, including its exact boundaries    | `Reorder within track set: <title>`                                      | Only change child order; preserve membership.                                                   |
| Standalone position outside the source's set                           | `Move out of track set`                                                  | Leave the parent and become standalone.                                                         |
| Interior of a different set                                            | `Move to track set: <title>`                                             | Join the destination at the indicated position.                                                 |
| Outer edge band of a different set                                     | Root insertion line; standalone or leaving label according to the source | Place before/after the whole destination set without joining it.                                |
| Middle of a hidden set's marker                                        | `Add to track set: <title>`                                              | Join the hidden set; remain hidden until shown.                                                 |
| Another block while dragging a whole set                               | `Move track set here`                                                    | Reorder the whole set; never nest or merge parents.                                             |

The middle-half target is geometric, not time-based. Continuing toward a standalone target's outer quarters switches from grouping to reordering. The current set owns its full bounds; a child must leave them before it can become standalone. When the source is the first set, its child can be dropped in the six-unit band immediately above the plot to become standalone before the set. Inside-set lines are indented, while root insertion lines span the browser.

Set `allowTrackTransfer: false` to block individual tracks entering or leaving. Both source and destination must allow a membership change. Internal reordering and moving the whole unpinned set remain available. Invalid drag targets have no preview, and corresponding transfer-menu actions are disabled. This setting does not prevent explicit child deletion, `ungroupTrackSet`, or replacing store state.

Escape, pointer cancellation, window blur, resizing, store replacement, and intervening layout/data changes cancel a drag. Escape closes an open track context menu or cancels an active drag before it closes the track-set settings window. Successful placement retains track configuration and reusable data. A child moved to a standalone position becomes visible. A child moved into another set keeps its individual visibility setting. Leaving a two-member set automatically ungroups and shows the survivor in the same operation.

For keyboard alternatives, focus a track's left-margin handle and press Enter, Space, Shift+F10, or the Context Menu key. Choose Move to track set or Remove from track set; removing places the child immediately after its former set. Arrow keys navigate menu items and Escape closes the menu. Per-track top/bottom controls reorder within the current set. The bracket popup and context menu offer adjacent Move up/Move down actions.

## moveTrackItem, TrackMoveSource and TrackMoveDestination

Import `TrackMoveSource` and `TrackMoveDestination` from `@weng-lab/genomebrowser`. `moveTrackItem(source, destination)` atomically updates membership, `tracks`, and `order`. Invalid moves publish no partial state; dropping at an unchanged position succeeds without changing order.

`TrackMoveSource` has `kind: "track" | "set"` and an existing track or set `id`. `TrackMoveDestination` is either `{ trackSetId?, beforeTrackId? }` or `{ groupWithTrackId }`; the forms cannot be combined.

| Destination                     | Placement                                                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `{ trackSetId, beforeTrackId }` | Inside the named set, before one of its children.                                                                        |
| `{ trackSetId }`                | Append to that set.                                                                                                      |
| `{ beforeTrackId }`             | Standalone before that track; an anchor in a set means before its entire set.                                            |
| `{}`                            | Append as a standalone track or whole set at the end.                                                                    |
| `{ groupWithTrackId }`          | Create a pair at a standalone target, or append to its existing set without nesting. Source must be an individual track. |

A pair's new set is titled `Track set N`, numbered from the lowest number no set's title has, and gets a random ID such as `track-set-3f9a1c2b7d0e` that no track or set uses. The ID is never one a removed set had, so code that follows a set by ID never mistakes a new set for it.

The following imperative examples are independent operations against a store containing these IDs:

```ts
// Join a set, or reorder within it when already a member.
useTrackStore
  .getState()
  .moveTrackItem(
    { kind: "track", id: "signal-one" },
    { trackSetId: "regulatory", beforeTrackId: "annotations" },
  );

// Leave a set or reposition a standalone track at the end.
useTrackStore.getState().moveTrackItem({ kind: "track", id: "signal-one" }, {});

// Create a pair, or join the target's existing set.
useTrackStore
  .getState()
  .moveTrackItem({ kind: "track", id: "signal-one" }, { groupWithTrackId: "standalone-track" });

// Move all children to the end without changing membership.
useTrackStore.getState().moveTrackItem({ kind: "set", id: "regulatory" }, {});
```

Check each returned result before assuming the move succeeded. All pin and transfer restrictions apply. Whole sets may target only root positions. A hidden destination suppresses its new member's fetch demand without overwriting that member's independent visibility.

## Restoring track order

Import `validateTrackIds` and `getOrderedTracks` from `@weng-lab/genomebrowser/track-order` to check and order saved tracks without creating a store.

- `validateTrackIds(tracks)` returns `{ ok: true }` or a failure with code `DUPLICATE_TRACK_ID` and the repeated ID in the error message.
- `getOrderedTracks(tracks, pinnedTrackIds, trackSets)` returns `{ tracks, order }`, where `order` contains the ordered IDs. Pass validated tracks and sets. Duplicate track IDs throw. Each set moves as a unit at its first pin, missing pins reserve no space, and the tracks keep their original object identities. The input arrays stay unchanged.

## Persistence and supported scope

The host owns persistence. Save ordered track configuration, `trackSets`, `hiddenTrackIds`, and `pinnedTrackIds`; recreate tracks and pass the saved fields to `createTrackStore`. Core does not save browser state or serialize modules, callbacks, cached data, or resources. See the [persistence guide](../../02-guides/trackSets.md#save-and-restore-a-browsing-setup).

Track sets keep plots separate. Nesting, signal overlays, shared numerical scales, and inherited settings are outside this feature. Image downloads contain visible child tracks and titles, excluding brackets and controls. A track collection is a catalog for selecting tracks; catalog groups do not create runtime sets.

[Back to browser setup](README.md) ? [Track store](trackStore.md) ? [Complete export index](../README.md#public-export-index)
