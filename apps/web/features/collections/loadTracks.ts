import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { getOrderedTracks, type TrackSet } from "@weng-lab/genomebrowser/track-order";
import { trackLimitError } from "../browser/limits";
import type { BrowserSnapshot } from "../browser/snapshot";
import type { TrackEntry } from "./schema";
import { trackFile } from "./trackFile";

/** A collection or Library track to load into the open session. */
export type TrackToLoad = { entry: TrackEntry; library: boolean };

export type LoadOutcome<T extends TrackToLoad = TrackToLoad> =
  | {
      ok: true;
      /** The titles of the tracks added, in order. */
      added: string[];
      /** The session's IDs for the tracks added, in order. */
      ids: string[];
      /** The tracks given that were added, in order. */
      loaded: T[];
      skipped: number;
    }
  | LoadFailure;

type LoadFailure = { ok: false; code: string; error: string };

type SnapshotTrack = BrowserSnapshot["tracks"][number];

/**
 * Which of `tracks` a session showing `shown` would add: each whose file it doesn't show yet. The
 * rest are skipped. Tracks given together that show the same file are all added, as someone who
 * keeps one file twice, such as in two colors, wants both. Tracks without a file, such as the
 * ruler, are always added.
 */
export function planLoad<T extends { entry: TrackEntry }>(
  shown: readonly AnyTrackInstance[],
  tracks: readonly T[],
): { fresh: T[]; skipped: number } {
  const files = new Set(shown.flatMap((track) => trackFile(track) ?? []));
  const fresh = tracks.filter(({ entry }) => !files.has(trackFile(entry) ?? ""));
  return { fresh, skipped: tracks.length - fresh.length };
}

/** A session's tracks and track sets, in the tab's track store or in its saved snapshot. */
type SessionTrackState = {
  tracks: readonly AnyTrackInstance[];
  trackSets?: readonly TrackSet[];
};

/** A new session track, with its own ID, from a collection or Library track. */
export const sessionTrack = ({
  entry: { type, base, config, metadata },
  library,
}: TrackToLoad): SnapshotTrack => ({
  type,
  base: { ...base, id: crypto.randomUUID() },
  config,
  // Library tracks keep their data source fixed; collection tracks are the user's.
  source: library ? "host" : "user",
  ...(metadata && { metadata }),
});

/** Tracks to group in a new track set with `title`, each one of the tracks given to load. */
type TrackSetToLoad<T> = { title: string; tracks: readonly T[] };

/**
 * What adding `tracks` to `session` adds: a new track, with its own ID, for each that planLoad
 * finds fresh, and a new track set for each of `trackSets` that would hold two tracks or more.
 */
function prepareLoad<T extends TrackToLoad>(
  session: SessionTrackState,
  tracks: readonly T[],
  trackSets: readonly TrackSetToLoad<T>[],
) {
  const { fresh, skipped } = planLoad(session.tracks, tracks);
  const added = fresh.map(sessionTrack);
  const addedIds = new Map(fresh.map((track, index) => [track, added[index].base.id]));
  const addTrackSets = trackSets
    .map(({ title, tracks: grouped }) => ({
      id: crypto.randomUUID(),
      title,
      trackIds: [
        ...ungroupedTracks(session, grouped),
        ...grouped.flatMap((track) => addedIds.get(track) ?? []),
      ],
      visible: true,
    }))
    .filter(({ trackIds }) => trackIds.length > 1);
  const outcome = {
    ok: true as const,
    added: added.map(({ base }) => base.title),
    ids: added.map(({ base }) => base.id),
    loaded: fresh,
    skipped,
  };
  const refused = trackLimitError(session.tracks.length, fresh.length);
  return { added, addTrackSets, outcome, refused: fresh.length > 0 ? refused : undefined };
}

/**
 * Add tracks below the session's own, as new tracks with their own IDs, through the same change
 * as any other add, so it saves as edits do. A track whose file the session already shows is
 * skipped; tracks of one file given together all go in. Adds every other track or none. The
 * session owns the tracks from then on; collections never change them.
 *
 * With `trackSets`, the same change also groups tracks in new track sets, one for each, with its
 * title: those of its `tracks` that are added, and the session's tracks of their files that no
 * set holds yet. Each of a set's `tracks` must be one of `tracks`. A set needs two tracks, so
 * with fewer there's none.
 */
export function loadTracks<T extends TrackToLoad>(
  trackStore: TrackStoreInstance,
  tracks: readonly T[],
  trackSets: readonly TrackSetToLoad<T>[] = [],
): LoadOutcome<T> {
  const state = trackStore.getState();
  const { added, addTrackSets, outcome, refused } = prepareLoad(state, tracks, trackSets);
  if (added.length === 0) return outcome;
  if (refused) return { ok: false, code: "TRACK_LIMIT", error: refused };
  const applied = state.applyTrackChanges({
    add: added,
    ...(addTrackSets.length > 0 && { addTrackSets }),
  });
  return applied.ok ? outcome : applied;
}

/**
 * Add tracks to a saved session's snapshot as `loadTracks` adds them to the open session's
 * stores, for an agent's command on the server, which needs no tab. On success, `snapshot` is
 * the session after the change, its tracks in the order the browser shows them.
 */
export function loadTracksIntoSnapshot<T extends TrackToLoad>(
  snapshot: BrowserSnapshot,
  tracks: readonly T[],
  trackSets: readonly TrackSetToLoad<T>[] = [],
): (Extract<LoadOutcome<T>, { ok: true }> & { snapshot: BrowserSnapshot }) | LoadFailure {
  const { added, addTrackSets, outcome, refused } = prepareLoad(snapshot, tracks, trackSets);
  if (added.length === 0) return { ...outcome, snapshot };
  if (refused) return { ok: false, code: "TRACK_LIMIT", error: refused };
  const sets = [...(snapshot.trackSets ?? []), ...addTrackSets];
  const ordered = getOrderedTracks([...snapshot.tracks, ...added], snapshot.pinnedTrackIds, sets);
  return {
    ...outcome,
    snapshot: { ...snapshot, tracks: ordered.tracks, ...(sets.length > 0 && { trackSets: sets }) },
  };
}

/** The IDs of the session's tracks that show one of `tracks`' files and are in no track set. */
function ungroupedTracks(
  { tracks: shown, trackSets = [] }: SessionTrackState,
  tracks: readonly TrackToLoad[],
) {
  const files = new Set(tracks.flatMap(({ entry }) => trackFile(entry) ?? []));
  const grouped = new Set(trackSets.flatMap(({ trackIds }) => trackIds));
  return shown
    .filter(({ base }) => !grouped.has(base.id))
    .filter((track) => files.has(trackFile(track) ?? ""))
    .map(({ base }) => base.id);
}

/**
 * What loading did, as the panel and the Collections page report it. `copies` is how many tracks
 * were left out as the same version as another being added.
 */
export function loadMessage(outcome: LoadOutcome, copies = 0) {
  if (!outcome.ok) return outcome.error;
  const { added, skipped } = outcome;
  if (added.length === 0)
    return skipped === 1
      ? "That track is already in session."
      : "Those tracks are already in session.";
  const already =
    skipped === 0 ? "" : ` ${skipped} ${skipped === 1 ? "was" : "were"} already in session.`;
  const left =
    copies === 0 ? "" : ` ${copiesLabel(copies)} ${copies === 1 ? "was" : "were"} left out.`;
  return `Added ${tracksLabel(added)}.${already}${left}`;
}

/** How many identical copies, in words. */
export const copiesLabel = (count: number) =>
  `${count} identical ${count === 1 ? "copy" : "copies"}`;

/** One track by its title, or several by their count. */
export const tracksLabel = (titles: readonly string[]) =>
  titles.length === 1 ? titles[0] : `${titles.length} tracks`;
