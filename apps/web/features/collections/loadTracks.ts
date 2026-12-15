import type { AnyTrackInstance, TrackSetInput, TrackStoreInstance } from "@weng-lab/genomebrowser";
import type { TrackEntry } from "./schema";
import { trackFile } from "./views";
import { limitFailure } from "../browser/urlTracks";

/** A collection or Library track to load into the open session. */
export type TrackToLoad = { entry: TrackEntry; library: boolean };

export type LoadOutcome =
  | { ok: true; added: string[]; skipped: number; trackSet?: string }
  | { ok: false; code: string; error: string };

/**
 * Add tracks below the session's own, as new tracks with their own IDs, through the same change
 * as any other add, so it can be undone and saves as edits do. A track whose file the session
 * already shows is reused as a member when adding a set. Adds the tracks and set together.
 * The session owns the tracks from then on; collections never change them.
 */
export function loadTracks(
  trackStore: TrackStoreInstance,
  tracks: readonly TrackToLoad[],
  trackSet?: Pick<TrackSetInput, "id" | "title">,
): LoadOutcome {
  const state = trackStore.getState();
  const shown = new Map(
    state.tracks.flatMap((track) => {
      const file = trackFile(track);
      return file === undefined ? [] : [[file, track.base.id] as const];
    }),
  );
  const added: AnyTrackInstance[] = [];
  const trackIds = new Set<string>();
  for (const { entry, library } of tracks) {
    const file = trackFile(entry);
    const existing = file === undefined ? undefined : shown.get(file);
    if (existing) {
      trackIds.add(existing);
      continue;
    }
    const { base, config, metadata, type } = entry;
    const id = crypto.randomUUID();
    if (file !== undefined) shown.set(file, id);
    trackIds.add(id);
    added.push({
      type,
      base: { ...base, id },
      config,
      source: library ? "host" : "user",
      ...(metadata && { metadata }),
    });
  }

  const skipped = tracks.length - added.length;
  const existingSet = state.trackSets.find(({ id }) => id === trackSet?.id);
  const alreadyGrouped =
    existingSet?.trackIds.length === trackIds.size &&
    existingSet.trackIds.every((id) => trackIds.has(id));
  if (added.length === 0 && (!trackSet || alreadyGrouped)) {
    return { ok: true, added: [], skipped };
  }

  const refused = limitFailure(trackStore, added.length);
  if (refused) return refused;
  const applied = state.applyTrackChanges({
    add: added,
    ...(trackSet && { addTrackSets: [{ ...trackSet, trackIds: [...trackIds] }] }),
  });
  if (!applied.ok) return applied;
  return {
    ok: true,
    added: added.map(({ base }) => base.title),
    skipped,
    ...(trackSet && { trackSet: trackSet.title }),
  };
}

/** What loading did, as the panel reports it. */
export function loadMessage(outcome: LoadOutcome) {
  if (!outcome.ok) return outcome.error;
  const { added, skipped, trackSet } = outcome;
  if (trackSet && added.length === 0)
    return `Created the ${trackSet} track set from loaded tracks.`;
  if (added.length === 0)
    return skipped === 1 ? "That track is already loaded." : "Those tracks are already loaded.";
  const what = trackSet
    ? `the ${trackSet} track set`
    : added.length === 1
      ? added[0]
      : `${added.length} tracks`;
  const already =
    skipped === 0 ? "" : ` ${skipped} ${skipped === 1 ? "was" : "were"} already loaded.`;
  return `Added ${what}.${already}`;
}
