import {
  getTrackBlocks,
  type AnyTrackInstance,
  type TrackSet,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { limitFailure } from "../urlTracks";

/** What a change to the session's tracks did: done, or why not, which the panel reports. */
export type TrackListResult = { ok: true } | { ok: false; error: string };

const done: TrackListResult = { ok: true };

/** The fewest tracks a new track set starts with: a set of one groups nothing. */
export const minTrackSetSize = 2;

/** The title a new track set takes when none is typed: the first `Track set N` not taken. */
export function newTrackSetTitle(trackSets: readonly TrackSet[]) {
  const titles = new Set(trackSets.map(({ title }) => title));
  let number = trackSets.length + 1;
  while (titles.has(`Track set ${number}`)) number++;
  return `Track set ${number}`;
}

/**
 * Groups `trackIds` in a new track set titled `title`. Its tracks leave their places to join
 * the first of them, in browser order. Tracks already in a set can't join another.
 */
export function createTrackSet(
  trackStore: TrackStoreInstance,
  title: string,
  trackIds: readonly string[],
): TrackListResult {
  if (trackIds.length < minTrackSetSize)
    return { ok: false, error: `Choose at least ${minTrackSetSize} tracks for the set.` };
  const result = trackStore
    .getState()
    .createTrackSet({ id: crypto.randomUUID(), title, trackIds: [...trackIds] });
  return result;
}

/** Moves a track into the end of a track set, from on its own or from another set. */
export function moveToTrackSet(
  trackStore: TrackStoreInstance,
  trackId: string,
  trackSetId: string,
): TrackListResult {
  const result = trackStore
    .getState()
    .moveTrackItem({ kind: "track", id: trackId }, { trackSetId });
  return result;
}

/**
 * Takes a track out of its set, to stand on its own just after it. A set left with one track
 * ungroups, as core does whenever a set shrinks to one.
 */
export function takeOutOfTrackSet(
  trackStore: TrackStoreInstance,
  trackId: string,
): TrackListResult {
  const state = trackStore.getState();
  const blocks = getTrackBlocks(state);
  const index = blocks.findIndex(({ trackSet }) => trackSet?.trackIds.includes(trackId));
  if (index === -1) return done;
  const next = blocks[index + 1];
  const result = state.moveTrackItem(
    { kind: "track", id: trackId },
    next ? { beforeTrackId: next.trackIds[0] } : {},
  );
  return result;
}

/**
 * Unpins `trackIds` if any of them is pinned, and otherwise pins them all, in browser order.
 * Pass a set's tracks together, as the browser pins a set as a whole.
 */
export function togglePinned(
  trackStore: TrackStoreInstance,
  trackIds: readonly string[],
): TrackListResult {
  const state = trackStore.getState();
  const members = new Set(trackIds);
  const pinned = state.pinnedTrackIds.some((id) => members.has(id));
  const result = state.setPinnedTrackIds(
    pinned
      ? state.pinnedTrackIds.filter((id) => !members.has(id))
      : [...state.pinnedTrackIds, ...state.order.filter((id) => members.has(id))],
  );
  return result;
}

/**
 * What removing tracks took, so Undo can put them back: the tracks, the order they had, the
 * sets they were in as those were, and which of their tracks were hidden.
 */
export type RemovedTracks = {
  tracks: readonly AnyTrackInstance[];
  order: readonly string[];
  trackSets: readonly TrackSet[];
  hiddenTrackIds: readonly string[];
};

/** Removes `trackIds` from the session, returning what Undo needs to put them back. */
export function removeTracks(
  trackStore: TrackStoreInstance,
  trackIds: readonly string[],
): { ok: true; removed: RemovedTracks } | { ok: false; error: string } {
  const state = trackStore.getState();
  const leaving = new Set(trackIds);
  const tracks = state.tracks.filter(({ base }) => leaving.has(base.id));
  if (tracks.length === 0)
    return { ok: false, error: "Those tracks are no longer in the session." };
  const trackSets = state.trackSets.filter((trackSet) =>
    trackSet.trackIds.some((id) => leaving.has(id)),
  );
  // A set that shrinks to one ungroups and shows its last track, so that track's visibility is
  // kept as well as the removed tracks'. Tracks in sets that stay keep theirs, so Undo leaves
  // them as they are by then.
  const affected = new Set(leaving);
  for (const { trackIds: members } of trackSets) {
    const staying = members.filter((id) => !leaving.has(id));
    if (staying.length === 1) affected.add(staying[0]);
  }
  const result = state.applyTrackChanges({ remove: tracks.map(({ base }) => base.id) });
  if (!result.ok) return result;
  return {
    ok: true,
    removed: {
      tracks,
      order: state.order,
      trackSets,
      hiddenTrackIds: state.hiddenTrackIds.filter((id) => affected.has(id)),
    },
  };
}

/**
 * Puts removed tracks back where they were: in their places in the order, in their sets,
 * which come back if they went, and hidden if they were. A track the session has again, such
 * as one added since, stays as it is. Tracks moved since go back to where they were then too.
 */
export function restoreTracks(
  trackStore: TrackStoreInstance,
  removed: RemovedTracks,
): TrackListResult {
  const state = trackStore.getState();
  const present = new Set(state.tracks.map(({ base }) => base.id));
  const missing = removed.tracks.filter(({ base }) => !present.has(base.id));
  if (missing.length === 0) return done;
  const refused = limitFailure(trackStore, missing.length);
  if (refused) return { ok: false, error: refused.error };
  const back = new Set(missing.map(({ base }) => base.id));
  const grouped = new Set(state.trackSets.flatMap(({ trackIds }) => trackIds));
  const setIds = new Set(state.trackSets.map(({ id }) => id));
  // A set still here takes its tracks back; one that went comes back with them and its
  // members now on their own, such as the one a set of two left.
  const rejoining = removed.trackSets
    .filter(({ id }) => setIds.has(id))
    .flatMap(({ id, trackIds }) =>
      trackIds.filter((trackId) => back.has(trackId)).map((trackId) => ({ trackId, setId: id })),
    );
  // A set that would come back with fewer than two tracks, such as when the track a set of two
  // left has joined another set since, groups nothing, so its track comes back on its own.
  const recreated = removed.trackSets.flatMap((trackSet) => {
    if (setIds.has(trackSet.id)) return [];
    const trackIds = trackSet.trackIds.filter(
      (id) => back.has(id) || (present.has(id) && !grouped.has(id)),
    );
    return trackIds.length >= minTrackSetSize ? [{ ...trackSet, trackIds }] : [];
  });
  const added = state.applyTrackChanges({ add: missing, addTrackSets: recreated });
  if (!added.ok) return added;
  // The tracks are back from here on, so a step that fails is reported, and the rest go on.
  const failures: string[] = [];
  const check = (result: TrackListResult) => {
    if (!result.ok) failures.push(result.error);
  };
  for (const { trackId, setId } of rejoining) check(rejoinTrackSet(trackStore, trackId, setId));
  // Back to the order they had, with tracks added since after them. A set's tracks stay
  // together, at its first track's place, such as one that gained a track since.
  const now = trackStore.getState().order;
  const shown = new Set(now);
  const before = removed.order.filter((id) => shown.has(id));
  const placed = new Set(before);
  const setOf = new Map(
    trackStore.getState().trackSets.flatMap(({ id, trackIds }) => trackIds.map((t) => [t, id])),
  );
  const blocks = new Map<string, string[]>();
  for (const id of [...before, ...now.filter((id) => !placed.has(id))]) {
    const key = setOf.has(id) ? `set:${setOf.get(id)}` : `track:${id}`;
    blocks.set(key, [...(blocks.get(key) ?? []), id]);
  }
  check(trackStore.getState().reorderTracks([...blocks.values()].flat()));
  const hidden = new Set(trackStore.getState().hiddenTrackIds);
  for (const id of removed.hiddenTrackIds)
    if (shown.has(id) && !hidden.has(id))
      check(trackStore.getState().setTrackVisibility(id, false));
  return failures.length === 0
    ? done
    : {
        ok: false,
        error: `The tracks are back, but not all where they were: ${failures[0]}`,
      };
}

/**
 * Puts a track Undo brought back into the set it left. Core keeps a pinned track out of a set,
 * and any track out of a pinned set or one that keeps its tracks, so the move lifts the set's
 * pin and lock and puts them back after. The track then pins with its set, as it is now.
 */
function rejoinTrackSet(
  trackStore: TrackStoreInstance,
  trackId: string,
  trackSetId: string,
): TrackListResult {
  const state = trackStore.getState();
  const trackSet = state.trackSets.find(({ id }) => id === trackSetId);
  if (!trackSet) return { ok: false, error: "Its track set is no longer in the session." };
  const pins = state.pinnedTrackIds;
  const involved = new Set([trackId, ...trackSet.trackIds]);
  const pinned = new Set(pins);
  const setPinned = trackSet.trackIds.some((id) => pinned.has(id));
  const locked = trackSet.allowTrackTransfer === false;
  if (locked) {
    const opened = state.updateTrackSet(trackSetId, { allowTrackTransfer: true });
    if (!opened.ok) return opened;
  }
  const lifted = pins.some((id) => involved.has(id));
  if (lifted) trackStore.getState().setPinnedTrackIds(pins.filter((id) => !involved.has(id)));
  const moved = trackStore.getState().moveTrackItem({ kind: "track", id: trackId }, { trackSetId });
  if (lifted)
    trackStore.getState().setPinnedTrackIds(setPinned ? pins : pins.filter((id) => id !== trackId));
  if (locked) trackStore.getState().updateTrackSet(trackSetId, { allowTrackTransfer: false });
  return moved;
}

/** The titles of removed tracks as a notice names them: one by name, more by count. */
export function removedLabel(titles: readonly string[]) {
  return titles.length === 1 ? `“${titles[0]}”` : `${titles.length} tracks`;
}
