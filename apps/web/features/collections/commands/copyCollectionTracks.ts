import { z } from "zod";
import { maxTracksPerRequest } from "../schema";
import {
  collectionSummary,
  collectionSummarySchema,
  defineAccountCommand,
  destinationParams,
  saveTo,
} from "./define";
import { findTracks } from "./namedTracks";

export const copyCollectionTracks = defineAccountCommand({
  name: "copy_collection_tracks",
  description:
    "Copy tracks of the user's collections or the Library into one of the user's collections, as Copy to on the Collections page does: to the collection named, to a new collection, or to the default collection when neither is given. Tracks of several collections can be copied together. Each copy is a new track with its own ID and the original's settings and metadata; later changes to either stay separate. Copies go at the end of the collection, in the order given, even when it already holds a track of the same file. Copies every track or none. Returns the collection and each copy's new ID with the ID it was copied from.",
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxTracksPerRequest)
      .describe("Track IDs from find_collection_tracks, in the order to copy them."),
    ...destinationParams,
  }),
  result: z.strictObject({
    collection: collectionSummarySchema,
    copied: z.array(
      z.strictObject({
        id: z.string().describe("The copy's ID."),
        from: z.string().describe("The ID of the track it copies."),
        title: z.string(),
        type: z.string(),
      }),
    ),
  }),
  async run(app, { trackIds, ...destination }) {
    const found = await findTracks(app, trackIds);
    if (!found.ok) return found;
    const saved = await saveTo(
      app,
      destination,
      found.value.map(({ entry }) => ({ entry })),
    );
    if (!saved.ok) return saved;
    const { collection, added } = saved.value;
    return {
      ok: true,
      value: {
        collection: collectionSummary(collection),
        copied: found.value.map(({ id, entry }, index) => ({
          id: added[index],
          from: id,
          title: entry.base.title,
          type: entry.type,
        })),
      },
    };
  },
});
