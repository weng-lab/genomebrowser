import { getTrackBlocks } from "@weng-lab/genomebrowser/track-order";
import { z } from "zod";
import { trackUrls } from "../trackUrls";
import { defineStateCommand } from "./define";
import { metadataValueSchema } from "./trackMetadataSchema";

export const listTracks = defineStateCommand({
  name: "list_tracks",
  access: "read",
  description:
    "List the loaded tracks from top to bottom: each track's ID, title, type, whether it is pinned to the top, its file URLs, and its metadata. Tracks with the same type and URLs show the same file. Metadata holds descriptive fields, such as assay or cell type, and tags the user added. Use the IDs with set_track_metadata and remove_tracks.",
  params: z.strictObject({}),
  result: z.strictObject({
    tracks: z.array(
      z.strictObject({
        id: z.string(),
        title: z.string(),
        type: z.string(),
        pinned: z.boolean(),
        urls: z
          .record(z.string(), z.string())
          .describe(
            'The URLs of the files it shows, by setting, such as { "url": "https://…" }; none for the ruler. Other URLs, such as a BAM index, aren\'t listed.',
          ),
        metadata: z.record(z.string(), metadataValueSchema),
      }),
    ),
  }),
  run(snapshot) {
    const blocks = getTrackBlocks({
      order: snapshot.tracks.map(({ base }) => base.id),
      trackSets: snapshot.trackSets ?? [],
      pinnedTrackIds: snapshot.pinnedTrackIds,
    });
    const pinned = new Set(blocks.flatMap((block) => (block.pinned ? block.trackIds : [])));
    return {
      ok: true,
      value: {
        tracks: snapshot.tracks.map(({ type, base, config, metadata }) => ({
          id: base.id,
          title: base.title,
          type,
          pinned: pinned.has(base.id),
          urls: trackUrls(config),
          metadata: metadata ?? {},
        })),
      },
    };
  },
});
