import {
  getTrackBlocks,
  getTrackSortValueTypes,
  sortTrackItems,
  type AnyTrackInstance,
  type TrackMutationResult,
  type TrackSortOption,
  type TrackSortRule,
  type TrackSortValueType,
  type TrackStore,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";

export type {
  TrackSortDirection,
  TrackSortOption,
  TrackSortRule,
  TrackSortValue,
  TrackSortValueType,
} from "@weng-lab/genomebrowser";

/** The store state a sort reads: the tracks, their order, and which are grouped or pinned. */
type SortState = Pick<TrackStore, "tracks" | "order" | "trackSets" | "pinnedTrackIds">;

/**
 * The kinds of value each option reads from the items a sort moves, by option ID. Takes the
 * state rather than the store, so a form that follows the tracks can recompute them.
 */
export function trackSortValueTypes(
  state: SortState,
  options: readonly TrackSortOption[],
): Map<string, TrackSortValueType[]> {
  const { sortable } = getSortBlocks(state);
  return getTrackSortValueTypes(
    sortable.map(({ firstTrack }) => firstTrack),
    options,
  );
}

/**
 * The track IDs in the order `applyTrackSort` would commit, without changing the store: for a
 * host that shows a sort before applying it. Sorts standalone tracks and whole track sets. Each
 * set uses its first child in the current order, and keeps its internal order. A pinned item
 * stays at the top. Missing values sort last in either direction, and ties keep the current order.
 */
export function getTrackSortOrder(state: SortState, rules: readonly TrackSortRule[]): string[] {
  return sortTrackBlocks(state, rules).ids;
}

/** `getTrackSortOrder` with each track by ID and how many pinned tracks lead, for the preview. */
export function sortTrackBlocks(state: SortState, rules: readonly TrackSortRule[]) {
  const { byId, pinnedIds, sortable } = getSortBlocks(state);
  const ordered = sortTrackItems(sortable, rules, ({ firstTrack }) => firstTrack);
  return {
    ids: [...pinnedIds, ...ordered.flatMap(({ trackIds }) => trackIds)],
    byId,
    pinnedCount: pinnedIds.length,
  };
}

/** Commit the same order as the preview, using the store's current tracks. */
export function applyTrackSort(
  trackStore: TrackStoreInstance,
  rules: readonly TrackSortRule[],
): TrackMutationResult {
  const state = trackStore.getState();
  return state.reorderTracks(getTrackSortOrder(state, rules));
}

function getSortBlocks(state: SortState) {
  const byId = new Map(state.tracks.map((track) => [track.base.id, track]));
  const pinnedIds: string[] = [];
  const sortable: { trackIds: string[]; firstTrack: AnyTrackInstance }[] = [];
  for (const { pinned, trackIds } of getTrackBlocks(state)) {
    if (pinned) pinnedIds.push(...trackIds);
    else sortable.push({ trackIds, firstTrack: byId.get(trackIds[0])! });
  }
  return { byId, pinnedIds, sortable };
}
