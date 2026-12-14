import { getTrackBlocks, getTrackSortFields } from "@weng-lab/genomebrowser";
import type { AnyTrackInstance, TrackStore } from "@weng-lab/genomebrowser";
import type { TrackSortOption, TrackSortValue } from "@weng-lab/genomebrowser-ui";

/** Title plus fields with different values among the blocks the Sort tracks tab can move. */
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
