import { z } from "zod";
import { metadataValueSchema } from "../../browser/commands/trackMetadataSchema";
import { trackUrls } from "../../browser/trackUrls";
import { defineAccountCommand } from "./define";
import { findTracks } from "./namedTracks";

export const getCollectionTracks = defineAccountCommand({
  name: "get_collection_tracks",
  description:
    "Read every setting of some tracks of the user's collections or the Library, as the Collections page and a track's settings show them: title, type, display mode, height, color, file URLs, the type's own settings, and metadata. Use it to compare tracks, such as copies that find_collection_tracks reports with sameFile, or to check how a track is set up before adding or changing it. Returns the tracks in the order given.",
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(50)
      .describe("Track IDs from find_collection_tracks."),
  }),
  result: z.strictObject({
    tracks: z.array(
      z.strictObject({
        id: z.string(),
        collectionId: z.string(),
        collection: z.string().describe("The collection's name."),
        library: z.boolean().describe("A Library track, which can't be changed."),
        title: z.string(),
        type: z.string(),
        display: z.string().describe("The display mode, such as full or dense."),
        height: z.number(),
        color: z.string(),
        urls: z
          .record(z.string(), z.string())
          .describe("The URLs of the files it shows, by setting, as sameFile compares them."),
        config: z
          .record(z.string(), z.json())
          .describe("The type's own settings, every URL included, such as a BAM index."),
        metadata: z.record(z.string(), metadataValueSchema),
      }),
    ),
  }),
  async run(app, { trackIds }) {
    const found = await findTracks(app, trackIds);
    if (!found.ok) return found;
    return {
      ok: true,
      value: {
        tracks: found.value.map(({ id, entry, library, collection }) => ({
          id,
          collectionId: collection.id,
          collection: collection.name,
          library,
          title: entry.base.title,
          type: entry.type,
          display: entry.base.display,
          height: entry.base.height,
          color: entry.base.color,
          urls: trackUrls(entry.config),
          config: entry.config,
          metadata: entry.metadata ?? {},
        })),
      },
    };
  },
});
