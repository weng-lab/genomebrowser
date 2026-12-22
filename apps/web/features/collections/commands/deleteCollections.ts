import { z } from "zod";
import { trashDays } from "../schema";
import { collectionSummary, collectionSummarySchema, defineAccountCommand } from "./define";

const list = new Intl.ListFormat("en-US");

export const deleteCollections = defineAccountCommand({
  name: "delete_collections",
  description: `Delete some of the user's collections, as Delete on the Collections page does. Each goes, with its tracks, to Recently deleted, where restore_recently_deleted can bring it back for ${trashDays} days. My custom tracks, Default tracks, and Library collections can't be deleted; to empty one of the user's, remove its tracks with remove_collection_tracks. The user's Agent removals setting decides whether this runs: it may ask the user first, or refuse. Checks every ID first, and deletes nothing if any can't be deleted. Returns the deleted collections.`,
  removes: true,
  params: z.strictObject({
    collectionIds: z
      .array(z.string().min(1))
      .min(1)
      .max(50)
      .describe("IDs of the user's collections from list_collections."),
  }),
  result: z.strictObject({ deleted: z.array(collectionSummarySchema) }),
  async run(app, { collectionIds }) {
    const collections = new Map((await app.collections()).map((found) => [found.id, found]));
    const wanted = [...new Set(collectionIds)];
    const missing = wanted.filter((id) => !collections.has(id));
    if (missing.length > 0)
      return {
        ok: false,
        code: "NOT_FOUND",
        error: `No ${app.assembly} collection of the user's has the ID ${list.format(missing)}. Use IDs of the user's collections from list_collections; Library collections can't be deleted.`,
      };
    const kept = wanted.map((id) => collections.get(id)!).find(({ builtIn }) => builtIn);
    if (kept)
      return {
        ok: false,
        code: "INVALID_INPUT",
        error: `The ID ${kept.id} names ${kept.name}, which every user has and can't be deleted. Nothing was deleted.`,
      };
    for (const id of wanted) {
      const deleted = await app.deleteCollection(id);
      if (!deleted.ok) return deleted;
    }
    return {
      ok: true,
      value: { deleted: wanted.map((id) => collectionSummary(collections.get(id)!)) },
    };
  },
});
