import { z } from "zod";
import type { CommandFailure } from "../../../platform/commands";
import { maxSessionTracks } from "../../browser/limits";
import { libraryCollections, libraryTrackSetTitle } from "../library";
import { loadTracksIntoSnapshot } from "../loadTracks";
import { collectionTrackIdSchema } from "../schema";
import { defineSessionCommand, type CollectionsAccountApp, type NamedTrack } from "./define";

const track = z.strictObject({ id: z.string(), title: z.string(), type: z.string() });

const list = new Intl.ListFormat("en-US");

export const addCollectionTracks = defineSessionCommand({
  name: "add_collection_tracks",
  access: "write",
  description: `Add tracks from the user's collections or the Library to the session, by the IDs find_collection_tracks returns; tracks of several collections can be added together. Works whether or not the session is open in a tab; open tabs show the new tracks. Each becomes a new session track with its own ID, below the others, in the order given, with the collection's settings and metadata. A track whose file the session already shows is skipped, not added again, as is one whose file an earlier track of the same call shows, such as a collection's copy of a Library track named with the Library track. Adding every track of some Library collections, such as NCBI RefSeq, groups them in a track set named after the collection, as the Collections page does, even alongside other tracks. Adds every other track or none: an unknown ID, or more tracks than the session has room for (it holds ${maxSessionTracks}), adds nothing. The session has saved them when it replies, so other tools see them. Returns the tracks added, with their session IDs, and the tracks skipped, with the IDs given: the session shows each one's file, from before the call or from a track it added.`,
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxSessionTracks)
      .describe("Track IDs from find_collection_tracks, in the order to add them."),
  }),
  result: z.strictObject({ added: z.array(track), skipped: z.array(track) }),
  read: (app, { trackIds }) => findTracks(app, trackIds),
  run(snapshot, _params, found) {
    const outcome = loadTracksIntoSnapshot(snapshot, found, trackSets(found));
    if (!outcome.ok) return outcome;
    const loaded = new Set(outcome.loaded);
    const described = ({ id, entry }: NamedTrack) => ({
      id,
      title: entry.base.title,
      type: entry.type,
    });
    return {
      ok: true,
      snapshot: outcome.snapshot,
      value: {
        added: outcome.loaded.map((each, index) => ({
          ...described(each),
          id: outcome.ids[index],
        })),
        skipped: found.filter((each) => !loaded.has(each)).map(described),
      },
    };
  },
});

/**
 * The tracks `ids` name, in order, once each: Library tracks of the session's assembly, from
 * their collections' files, and the user's collection tracks, from their collections. Fails,
 * naming them, if any ID names no track of the assembly.
 */
async function findTracks(
  { assembly, collections, readLibrary }: CollectionsAccountApp,
  ids: readonly string[],
): Promise<{ ok: true; value: NamedTrack[] } | CommandFailure> {
  const wanted = [...new Set(ids)];
  // The user's track IDs are UUIDs; any other ID can only name a Library track.
  const fromLibrary = wanted.filter((id) => !collectionTrackIdSchema.safeParse(id).success);
  const shelved = new Set(libraryCollections(assembly).map(({ id }) => id));
  const opened = [...new Set(fromLibrary.map((id) => id.split("::")[0]))].filter((id) =>
    shelved.has(id),
  );
  const [library, mine] = await Promise.all([
    Promise.all(opened.map(readLibrary)),
    fromLibrary.length < wanted.length ? collections() : [],
  ]);
  const found = new Map<string, Omit<NamedTrack, "id">>();
  for (const { tracks } of library)
    for (const { id, entry } of tracks) found.set(id, { entry, library: true });
  for (const { tracks } of mine)
    for (const { id, entry } of tracks) found.set(id, { entry, library: false });
  const missing = wanted.filter((id) => !found.has(id));
  if (missing.length > 0)
    return {
      ok: false,
      code: "TRACK_NOT_FOUND",
      error: `No ${assembly} collection track has the ID ${list.format(missing)}. Use IDs from find_collection_tracks.`,
    };
  return { ok: true, value: wanted.map((id) => ({ id, ...found.get(id)! })) };
}

/**
 * The track sets adding `tracks` makes, as the Collections page adds them: one for each Library
 * collection marked `addsAsTrackSet` whose every track is among them, named after it, however
 * many other tracks they come with.
 */
function trackSets(tracks: readonly NamedTrack[]) {
  const byCollection = Map.groupBy(
    tracks.filter(({ library }) => library),
    ({ id }) => id.split("::")[0],
  );
  return [...byCollection.values()].flatMap((grouped) => {
    const title = libraryTrackSetTitle(grouped.map(({ id }) => id));
    return title === undefined ? [] : [{ title, tracks: grouped }];
  });
}
