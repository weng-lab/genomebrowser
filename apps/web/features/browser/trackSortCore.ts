import {
  getTrackBlocks,
  getTrackSortFields,
  sortTrackItems,
} from "@weng-lab/genomebrowser/track-order";
import type {
  TrackSet,
  TrackSortDirection,
  TrackSortRule,
} from "@weng-lab/genomebrowser/track-order";
import type { AnyTrackInstance } from "@weng-lab/genomebrowser";

export type SortRequest = { field: string; direction?: TrackSortDirection };

/** Sorts standalone tracks and sets using the same rules as the browser's Sort Tracks dialog. */
export function sortTrackList<T extends AnyTrackInstance>(
  {
    tracks,
    trackSets = [],
    pinnedTrackIds,
  }: {
    tracks: readonly T[];
    trackSets?: readonly TrackSet[];
    pinnedTrackIds: readonly string[];
  },
  by: readonly SortRequest[],
): { ok: true; tracks: T[] } | { ok: false; code: string; error: string } {
  const fields = getTrackSortFields(tracks);
  const available = new Map(fields.map((field) => [field.id, field]));
  const rules: TrackSortRule[] = [];
  const unknown: string[] = [];
  for (const { field, direction = "ascending" } of by) {
    const option = available.get(field);
    if (option) {
      rules.push({ option, direction });
    } else {
      unknown.push(`"${field}"`);
    }
  }
  if (unknown.length) {
    const ids = fields.map(({ id }) => `"${id}"`).join(", ");
    return {
      ok: false,
      code: "UNKNOWN_SORT_FIELD",
      error: `Unknown sort field ${unknown.join(", ")}. Available fields: ${ids}`,
    };
  }

  const byId = new Map(tracks.map((track) => [track.base.id, track]));
  function getTrack(id: string) {
    const track = byId.get(id);
    if (!track) {
      throw new Error(`No track found for id: ${id}`);
    }
    return track;
  }
  const blocks = getTrackBlocks({ order: [...byId.keys()], trackSets, pinnedTrackIds });
  const pinned = blocks.filter((block) => block.pinned);
  const ordered = sortTrackItems(
    blocks.filter((block) => !block.pinned),
    rules,
    ({ trackIds }) => getTrack(trackIds[0]),
  );
  return {
    ok: true,
    tracks: [...pinned, ...ordered].flatMap(({ trackIds }) => trackIds.map(getTrack)),
  };
}
