import type { MockSet, MockTrack } from "./data";
import { blocksOf } from "./parts";

// MOCKUP ONLY: a collection's order with sets in it. One operation covers putting tracks in order,
// into a set, and out of one: some tracks go before another, in a set or in none.

/**
 * Where tracks go: before the track `before`, or at the end, of a set or of the collection. In the
 * collection, `before` is the first track of a set to go before the whole set.
 */
export type Place = { setId?: string; before?: string };

/** The sets all of whose tracks are moving, which stay sets wherever they go. */
export function wholeSets(tracks: readonly MockTrack[], moving: ReadonlySet<string>) {
  const left = new Set(tracks.flatMap(({ id, setId }) => (moving.has(id) ? [] : [setId])));
  return new Set(tracks.flatMap(({ setId }) => (setId && !left.has(setId) ? [setId] : [])));
}

/**
 * The tracks with those `moving` put in their place, in the order they had. Those going into a set
 * join it. Out of a set, a track leaves the one it was in, unless all of its set moves.
 */
export function placeTracks(
  tracks: readonly MockTrack[],
  sets: readonly MockSet[],
  moving: ReadonlySet<string>,
  { setId, before }: Place,
): MockTrack[] {
  const whole = wholeSets(tracks, moving);
  if (setId && whole.has(setId)) return [...tracks];
  const rest = tracks.filter(({ id }) => !moving.has(id));
  const moved = tracks
    .filter(({ id }) => moving.has(id))
    .map((track) => {
      const keeps = !setId && track.setId && whole.has(track.setId);
      return keeps ? track : { ...track, setId };
    });
  // The first track at or after the place that isn't itself moving.
  const ahead = (from: readonly MockTrack[]) => {
    const start = before === undefined ? from.length : from.findIndex(({ id }) => id === before);
    return from.slice(start).find(({ id }) => !moving.has(id));
  };
  const next = ahead(setId ? tracks.filter((track) => track.setId === setId) : tracks);
  const at = next
    ? rest.indexOf(next)
    : setId
      ? rest.findLastIndex((track) => track.setId === setId) + 1
      : rest.length;
  return inOrder([...rest.slice(0, at), ...moved, ...rest.slice(at)], sets);
}

/** The tracks with each set's together, where its first is. */
export const inOrder = (tracks: readonly MockTrack[], sets: readonly MockSet[]) =>
  blocksOf(tracks, sets).flatMap((block) => block.tracks);
