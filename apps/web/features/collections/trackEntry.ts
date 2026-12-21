import { trackEntrySchema, type TrackEntry } from "./schema";

/** What a track holds that a collection keeps: a session's track, in a tab or as saved. */
type SavedTrack = { type: string; base: { id: string }; config?: unknown; metadata?: unknown };

/**
 * A session track as an entry to save in a collection, or one checked and created from a URL:
 * without its ID or where it came from. The Save session tracks button and agents both save
 * these.
 */
export function entryFromTrack({ type, base, config, metadata }: SavedTrack): TrackEntry {
  const { id: _id, ...rest } = base;
  // Not a clone: JSON leaves out settings cleared to undefined, which `config`'s JSON schema
  // rejects, as a session snapshot does.
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone
  return trackEntrySchema.parse(JSON.parse(JSON.stringify({ type, base: rest, config, metadata })));
}
