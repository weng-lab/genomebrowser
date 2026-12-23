import { z } from "zod";
import { maxSessionTracks } from "../../browser/limits";
import { libraryTrackSetTitle } from "../library";
import { loadTracksIntoSnapshot } from "../loadTracks";
import { defineSessionCommand, type NamedTrack } from "./define";
import { findTracks } from "./namedTracks";

const track = z.strictObject({ id: z.string(), title: z.string(), type: z.string() });

export const addCollectionTracks = defineSessionCommand({
  name: "add_collection_tracks",
  access: "write",
  description: `Add tracks from the user's collections or the Library to the session, by the IDs find_collection_tracks returns; tracks of several collections can be added together. Works whether or not the session is open in a tab; open tabs show the new tracks. Each becomes a new session track with its own ID, below the others, in the order given, with the collection's settings and metadata. A track whose file the session already shows is skipped, not added again. Tracks of one call that show the same file are all added, such as a collection's copy of a Library track named with the Library track, so name only one of them unless the user wants the file more than once. Adding every track of some Library collections, such as NCBI RefSeq, groups them in a track set named after the collection, as the Collections page does, even alongside other tracks. Adds every other track or none: an unknown ID, or more tracks than the session has room for (it holds ${maxSessionTracks}), adds nothing. The session has saved them when it replies, so other tools see them. Returns the tracks added, with their session IDs, and the tracks skipped, with the IDs given: the session showed each one's file before the call.`,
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
