import { z } from "zod";
import { maxSessionTracks } from "../../browser/limits";
import { defineBrowserCommand } from "./define";

const track = z.strictObject({ id: z.string(), title: z.string(), type: z.string() });

export const addCollectionTracks = defineBrowserCommand({
  name: "add_collection_tracks",
  description: `Add tracks from the user's collections or the Library to the session, by the IDs find_collection_tracks returns; tracks of several collections can be added together. Each becomes a new session track with its own ID, below the others, in the order given, with the collection's settings and metadata. A track whose file the session already shows is skipped, not added again, as is one whose file an earlier track of the same call shows, such as a collection's copy of a Library track named with the Library track. Adding every track of some Library collections, such as NCBI RefSeq, groups them in a track set named after the collection, as the Collections page does, even alongside other tracks. Adds every other track or none: an unknown ID, or more tracks than the session has room for (it holds ${maxSessionTracks}), adds nothing. The reply waits until the session has saved them, so other tools see them. Returns the tracks added, with their session IDs, and the tracks skipped, with the IDs given: the session shows each one's file, from before the call or from a track it added.`,
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxSessionTracks)
      .describe("Track IDs from find_collection_tracks, in the order to add them."),
  }),
  // A Library collection's file loads in the tab before its tracks can be added.
  timeoutMs: 30_000,
  changesSession: true,
  result: z.strictObject({ added: z.array(track), skipped: z.array(track) }),
  async run({ addCollectionTracks }, { trackIds }, signal) {
    const outcome = await addCollectionTracks(trackIds, signal);
    if (!outcome.ok) return outcome;
    return { ok: true, value: { added: outcome.added, skipped: outcome.skipped } };
  },
});
