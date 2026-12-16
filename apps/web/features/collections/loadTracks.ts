import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import type { TrackEntry } from "./schema";
import { trackFile } from "./trackFile";
import { limitFailure } from "../browser/urlTracks";

/** A collection or Library track to load into the open session. */
export type TrackToLoad = { entry: TrackEntry; library: boolean };

export type LoadOutcome =
  | {
      ok: true;
      /** The titles of the tracks added, in order. */
      added: string[];
      /** The session's IDs for the tracks added, in order. */
      ids: string[];
      skipped: number;
    }
  | { ok: false; code: string; error: string };

/**
 * Which of `tracks` a session showing `shown` would add: each whose file it doesn't show yet,
 * once. The rest are skipped. Tracks without a file, such as the ruler, are always added.
 */
export function planLoad<T extends { entry: TrackEntry }>(
  shown: readonly AnyTrackInstance[],
  tracks: readonly T[],
): { fresh: T[]; skipped: number } {
  const files = new Set(shown.map(trackFile));
  const fresh = tracks.filter(({ entry }) => {
    const file = trackFile(entry);
    if (file === undefined) {
      return true;
    }
    if (files.has(file)) {
      return false;
    }
    files.add(file);
    return true;
  });
  return { fresh, skipped: tracks.length - fresh.length };
}

/**
 * Add tracks below the session's own, as new tracks with their own IDs, through the same change
 * as any other add, so it saves as edits do. A track whose file the session already shows is
 * skipped, as is a repeat within the batch. Adds every other track or none. The session owns the
 * tracks from then on; collections never change them.
 */
export function loadTracks(
  trackStore: TrackStoreInstance,
  tracks: readonly TrackToLoad[],
): LoadOutcome {
  const { fresh, skipped } = planLoad(trackStore.getState().tracks, tracks);
  if (fresh.length === 0) {
    return { ok: true, added: [], ids: [], skipped };
  }
  const refused = limitFailure(trackStore, fresh.length);
  if (refused) {
    return refused;
  }
  const added = fresh.map(
    ({ entry: { type, base, config, metadata }, library }): AnyTrackInstance => ({
      type,
      base: { ...base, id: crypto.randomUUID() },
      config,
      // Library tracks keep their data source fixed; collection tracks are the user's.
      source: library ? "host" : "user",
      ...(metadata && { metadata }),
    }),
  );
  const applied = trackStore.getState().applyTrackChanges({ add: added });
  if (!applied.ok) {
    return applied;
  }
  return {
    ok: true,
    added: added.map(({ base }) => base.title),
    ids: added.map(({ base }) => base.id),
    skipped,
  };
}

/** What loading did, as the panel and the Collections page report it. */
export function loadMessage(outcome: LoadOutcome) {
  if (!outcome.ok) {
    return outcome.error;
  }
  const { added, skipped } = outcome;
  if (added.length === 0) {
    return skipped === 1
      ? "That track is already in session."
      : "Those tracks are already in session.";
  }
  const already =
    skipped === 0 ? "" : ` ${skipped} ${skipped === 1 ? "was" : "were"} already in session.`;
  return `Added ${tracksLabel(added)}.${already}`;
}

/** One track by its title, or several by their count. */
export const tracksLabel = (titles: readonly string[]) =>
  titles.length === 1 ? titles[0] : `${titles.length} tracks`;
