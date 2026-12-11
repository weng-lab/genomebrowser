import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import type { TrackEntry } from "./schema";
import { trackFile } from "./views";
import { limitFailure } from "../browser/urlTracks";

/** A collection or Library track to load into the open session. */
export type TrackToLoad = { entry: TrackEntry; library: boolean };

export type LoadOutcome =
  | { ok: true; added: string[]; skipped: number }
  | { ok: false; code: string; error: string };

/**
 * Add tracks below the session's own, as new tracks with their own IDs, through the same change
 * as any other add, so it can be undone and saves as edits do. A track whose file the session
 * already shows is skipped, as is a repeat within the batch. Adds every other track or none.
 * The session owns the tracks from then on; collections never change them.
 */
export function loadTracks(
  trackStore: TrackStoreInstance,
  tracks: readonly TrackToLoad[],
): LoadOutcome {
  const shown = new Set(trackStore.getState().tracks.map(trackFile));
  const fresh = tracks.filter(({ entry }) => {
    const file = trackFile(entry);
    if (file === undefined) {
      return true;
    }
    if (shown.has(file)) {
      return false;
    }
    shown.add(file);
    return true;
  });
  if (fresh.length === 0) {
    return { ok: true, added: [], skipped: tracks.length };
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
    skipped: tracks.length - fresh.length,
  };
}

/** What loading did, as the panel reports it. */
export function loadMessage(outcome: LoadOutcome) {
  if (!outcome.ok) {
    return outcome.error;
  }
  const { added, skipped } = outcome;
  if (added.length === 0) {
    return skipped === 1 ? "That track is already loaded." : "Those tracks are already loaded.";
  }
  const what = added.length === 1 ? added[0] : `${added.length} tracks`;
  const already =
    skipped === 0 ? "" : ` ${skipped} ${skipped === 1 ? "was" : "were"} already loaded.`;
  return `Added ${what}.${already}`;
}
