import type { CommandFailure } from "../../../platform/commands";
import { libraryCollections } from "../library";
import { collectionTrackIdSchema } from "../schema";
import type { CollectionsAccountApp, NamedTrack } from "./define";

const list = new Intl.ListFormat("en-US");

/**
 * The tracks `ids` name, in order, once each: Library tracks of the session's assembly, from
 * their collections' files, and the user's collection tracks, from their collections. Fails,
 * naming them, if any ID names no track of the assembly.
 */
export async function findTracks(
  { assembly, collections, readLibrary }: CollectionsAccountApp,
  ids: readonly string[],
): Promise<{ ok: true; value: NamedTrack[] } | CommandFailure> {
  const wanted = [...new Set(ids)];
  // The user's track IDs are UUIDs; any other ID can only name a Library track.
  const fromLibrary = wanted.filter((id) => !collectionTrackIdSchema.safeParse(id).success);
  const shelved = new Map(libraryCollections(assembly).map(({ id, name }) => [id, name]));
  const opened = [...new Set(fromLibrary.map((id) => id.split("::")[0]))].filter((id) =>
    shelved.has(id),
  );
  const [library, mine] = await Promise.all([
    Promise.all(opened.map(readLibrary)),
    fromLibrary.length < wanted.length ? collections() : [],
  ]);
  const found = new Map<string, Omit<NamedTrack, "id">>();
  for (const [index, { tracks }] of library.entries()) {
    const collection = { id: opened[index], name: shelved.get(opened[index])! };
    for (const { id, entry } of tracks) found.set(id, { entry, library: true, collection });
  }
  for (const { id: collectionId, name, tracks } of mine)
    for (const { id, entry } of tracks)
      found.set(id, { entry, library: false, collection: { id: collectionId, name } });
  const missing = wanted.filter((id) => !found.has(id));
  if (missing.length > 0)
    return {
      ok: false,
      code: "TRACK_NOT_FOUND",
      error: `No ${assembly} collection track has the ID ${list.format(missing)}. Use IDs from find_collection_tracks.`,
    };
  return { ok: true, value: wanted.map((id) => ({ id, ...found.get(id)! })) };
}
