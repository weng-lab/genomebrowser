import {
  getTrackBlocks,
  getTrackSortFields,
  type AnyTrackInstance,
  type TrackStore,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import {
  applyTrackSort,
  type TrackSortDirection,
  type TrackSortOption,
  type TrackSortRule,
  type TrackSortValue,
} from "@weng-lab/genomebrowser-ui";

/** Title plus fields with different values among the blocks the dialog can move. */
export function getTrackSortOptions(
  state: Pick<TrackStore, "tracks" | "order" | "trackSets" | "pinnedTrackIds">,
): TrackSortOption[] {
  const firstIds = new Set(
    getTrackBlocks(state).flatMap(({ pinned, trackIds }) => (pinned ? [] : [trackIds[0]])),
  );
  const sortable = state.tracks.filter((track) => firstIds.has(track.base.id));
  return getTrackSortFields(sortable).filter(
    (field) => field.id === "title" || distinctValues(sortable, field) > 1,
  );
}

function distinctValues(tracks: readonly AnyTrackInstance[], field: TrackSortOption) {
  return new Set(tracks.map((track) => valueKey(field.value(track)))).size;
}

// `1` and `"1"` are different values, while `null` and a missing field both mean none.
function valueKey(value: TrackSortValue) {
  return value === null || value === undefined ? "none" : `${typeof value}:${value}`;
}

/** One level of a sort by field ID. Ascending when no direction is given. */
export type TrackSortRequest = { field: string; direction?: TrackSortDirection };

type SortOutcome = { ok: true } | { ok: false; code: string; error: string };

/**
 * Sort the store's tracks once by the given fields in priority order, as the dialog's
 * Apply order does. The fields are `title`, `type`, and `meta:<name>` for any metadata
 * field a loaded track has. Fails without changing the order when a field is unknown.
 */
export function sortTracks(
  trackStore: TrackStoreInstance,
  sort: readonly TrackSortRequest[],
): SortOutcome {
  const available = getTrackSortFields(trackStore.getState().tracks);
  const rules: TrackSortRule[] = [];
  const unknown: string[] = [];
  for (const { field, direction = "ascending" } of sort) {
    const option = available.find(({ id }) => id === field);
    if (option) rules.push({ option, direction });
    else unknown.push(`"${field}"`);
  }
  if (unknown.length > 0) {
    const ids = available.map(({ id }) => `"${id}"`).join(", ");
    const error = `Unknown sort field ${unknown.join(", ")}. Available fields: ${ids}`;
    return { ok: false, code: "UNKNOWN_SORT_FIELD", error };
  }
  return applyTrackSort(trackStore, rules);
}
