import { maxSessionTracks } from "../sessions/schema";
import type { SessionSnapshot } from "../sessions/snapshot.ts";
import type { TrackEntry } from "./schema";

export type SessionTrack = SessionSnapshot["tracks"][number];

/** A saved or Library track, ready to load into a session under its ID. */
export type LoadableTrack = { id: string; entry: TrackEntry; library: boolean };

/** What adding does with a track the session already has: leave it, or reset it to the entry. */
export type OnExisting = "skip" | "replace";

/** The tracks an addition added, left as they were, and reset to their entries. */
export type TrackAdditionSummary = { added: string[]; skipped: string[]; replaced: string[] };

export type TrackAdditions<Track> =
  | ({ ok: true; tracks: (Track | SessionTrack)[] } & TrackAdditionSummary)
  | { ok: false; code: "TRACK_LIMIT"; error: string };

/**
 * The session track a loadable track becomes. It loads under the track's ID, so the session
 * recognizes it when it is added again. The session owns its values from then on. Library tracks
 * keep their data source fixed; saved tracks are the user's.
 */
export function sessionTrack({ id, entry, library }: LoadableTrack): SessionTrack {
  return {
    type: entry.type,
    base: { ...entry.base, id },
    config: entry.config,
    source: library ? "host" : "user",
    ...(entry.metadata && { metadata: entry.metadata }),
  };
}

/**
 * A session's tracks with `incoming` added below them, in order. A track the session already
 * has is skipped, or replaced in place with its entry's values. Adds every new track or none:
 * fails when the session would hold more than `maxSessionTracks`.
 */
export function planTrackAdditions<Track extends { base: { id: string } }>(
  current: readonly Track[],
  incoming: readonly LoadableTrack[],
  onExisting: OnExisting,
): TrackAdditions<Track> {
  const held = new Set(current.map(({ base }) => base.id));
  const fresh = incoming.filter(({ id }) => !held.has(id));
  const existing = incoming.filter(({ id }) => held.has(id));
  if (current.length + fresh.length > maxSessionTracks) {
    const room = Math.max(0, maxSessionTracks - current.length);
    return {
      ok: false,
      code: "TRACK_LIMIT",
      error: `A session holds at most ${maxSessionTracks} tracks. This one has ${current.length}, which leaves room for ${room}, not ${fresh.length}. No tracks were added.`,
    };
  }
  const replacements = new Map(
    onExisting === "replace" ? existing.map((track) => [track.id, sessionTrack(track)]) : [],
  );
  return {
    ok: true,
    tracks: [
      ...current.map((track) => replacements.get(track.base.id) ?? track),
      ...fresh.map(sessionTrack),
    ],
    added: fresh.map(({ id }) => id),
    skipped: onExisting === "skip" ? existing.map(({ id }) => id) : [],
    replaced: [...replacements.keys()],
  };
}

/** A session's tracks and pins without the tracks of the given IDs, or undefined when it has none. */
export function withoutTracks(
  snapshot: Pick<SessionSnapshot, "tracks" | "pinnedTrackIds">,
  trackIds: readonly string[],
) {
  const gone = new Set(trackIds);
  if (!snapshot.tracks.some(({ base }) => gone.has(base.id))) return undefined;
  return {
    tracks: snapshot.tracks.filter(({ base }) => !gone.has(base.id)),
    pinnedTrackIds: snapshot.pinnedTrackIds.filter((id) => !gone.has(id)),
  };
}
