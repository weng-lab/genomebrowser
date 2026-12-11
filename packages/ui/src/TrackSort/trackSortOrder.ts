import { getTrackBlocks, getTrackSortValueTypes, sortTrackItems } from "@weng-lab/genomebrowser";
import type {
  AnyTrackInstance,
  TrackMutationResult,
  TrackSortOption,
  TrackSortRule,
  TrackSortValueType,
  TrackStore,
  TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { existing } from "../invariants";

export type {
  TrackSortDirection,
  TrackSortOption,
  TrackSortRule,
  TrackSortValue,
  TrackSortValueType,
} from "@weng-lab/genomebrowser";

export function trackSortValueTypes(
  trackStore: TrackStoreInstance,
  options: readonly TrackSortOption[],
): Map<string, TrackSortValueType[]> {
  const { sortable } = getSortBlocks(trackStore.getState());
  return getTrackSortValueTypes(
    sortable.map(({ firstTrack }) => firstTrack),
    options,
  );
}

/**
 * Sorts standalone tracks and whole track sets. Each set uses its first child in
 * the current order, and keeps its internal order. A pinned item stays at the top.
 * Missing values sort last in either direction, and ties keep the current order.
 * Returns the result of committing the full order with `reorderTracks`.
 */
export function applyTrackSort(
  trackStore: TrackStoreInstance,
  rules: readonly TrackSortRule[],
): TrackMutationResult {
  const state = trackStore.getState();
  const { pinnedIds, sortable } = getSortBlocks(state);
  const ordered = sortTrackItems(sortable, rules, ({ firstTrack }) => firstTrack);
  return state.reorderTracks([...pinnedIds, ...ordered.flatMap(({ trackIds }) => trackIds)]);
}

function getSortBlocks(state: TrackStore) {
  const byId = new Map(state.tracks.map((track) => [track.base.id, track]));
  const pinnedIds: string[] = [];
  const sortable: { trackIds: string[]; firstTrack: AnyTrackInstance }[] = [];
  for (const { pinned, trackIds } of getTrackBlocks(state)) {
    if (pinned) {
      pinnedIds.push(...trackIds);
    } else {
      sortable.push({ trackIds, firstTrack: existing(byId, trackIds[0]) });
    }
  }
  return { pinnedIds, sortable };
}
