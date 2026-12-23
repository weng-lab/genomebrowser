import { z } from "zod";
import { maxTracksPerRequest, trashDays, type Collection } from "../schema";
import { collectionSummary, collectionSummarySchema, defineAccountCommand } from "./define";

const list = new Intl.ListFormat("en-US");

export const removeCollectionTracks = defineAccountCommand({
  name: "remove_collection_tracks",
  description: `Remove tracks from the user's collections, as Remove on the Collections page does. They go to Recently deleted, where restore_recently_deleted can put them back in their place for ${trashDays} days. Library tracks can't be removed. The user's Agent removals setting decides whether this runs: it may ask the user first, or refuse. Returns each collection that changed and the tracks removed from it.`,
  removes: true,
  params: z.strictObject({
    trackIds: z
      .array(z.string().min(1))
      .min(1)
      .max(maxTracksPerRequest)
      .describe("IDs of tracks of the user's collections, from find_collection_tracks."),
  }),
  result: z.strictObject({
    collections: z.array(
      z.strictObject({
        collection: collectionSummarySchema,
        removed: z.array(z.strictObject({ id: z.string(), title: z.string(), type: z.string() })),
      }),
    ),
  }),
  async run(app, { trackIds }) {
    const holding = new Map(
      (await app.collections()).flatMap((collection) =>
        collection.tracks.map((track) => [track.id, { collection, track }] as const),
      ),
    );
    const wanted = [...new Set(trackIds)];
    const missing = wanted.filter((id) => !holding.has(id));
    if (missing.length > 0)
      return {
        ok: false,
        code: "TRACK_NOT_FOUND",
        error: `No ${app.assembly} collection of the user's has a track with the ID ${list.format(missing)}. Use IDs from find_collection_tracks; Library tracks can't be removed.`,
      };
    const bySource = new Map<Collection, string[]>();
    for (const id of wanted) {
      const { collection } = holding.get(id)!;
      bySource.set(collection, [...(bySource.get(collection) ?? []), id]);
    }
    const collections = [];
    for (const [source, ids] of bySource) {
      const removed = await app.removeTracks(source.id, ids);
      if (!removed.ok) return removed;
      collections.push({
        collection: collectionSummary(removed.value.collection),
        removed: removed.value.removed.map((id) => {
          const { entry } = holding.get(id)!.track;
          return { id, title: entry.base.title, type: entry.type };
        }),
      });
    }
    return { ok: true, value: { collections } };
  },
});
