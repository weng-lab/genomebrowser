import { z } from "zod";
import { trashDays } from "../schema";
import { defineAccountCommand } from "./define";

const dayMs = 24 * 60 * 60 * 1000;

export const listRecentlyDeleted = defineAccountCommand({
  name: "list_recently_deleted",
  description: `List what the user deleted from their collections of the session's assembly in the last ${trashDays} days, newest first, as Recently deleted on the Collections page does: collections, each with the tracks it comes back with, and tracks removed on their own from collections that still exist. Each is deleted for good once its days run out. Restore them with restore_recently_deleted.`,
  params: z.strictObject({}),
  result: z.strictObject({
    assembly: z.string(),
    collections: z.array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        trackCount: z.number().int(),
        isDefault: z.boolean().optional().describe("It was the user's default collection."),
        deletedAt: z.string().describe("When it was deleted, as an ISO 8601 time."),
        daysLeft: z.number().int().describe("Whole days before it's deleted for good."),
      }),
    ),
    tracks: z.array(
      z.strictObject({
        id: z.string(),
        title: z.string(),
        type: z.string(),
        collectionId: z.string(),
        collectionName: z.string(),
        deletedAt: z.string().describe("When it was removed, as an ISO 8601 time."),
        daysLeft: z.number().int().describe("Whole days before it's deleted for good."),
      }),
    ),
  }),
  async run(app) {
    const trash = await app.trash();
    const now = Date.now();
    // As Recently deleted on the Collections page counts them.
    const daysLeft = (deletedAt: Date) =>
      Math.max(0, trashDays - Math.floor((now - deletedAt.getTime()) / dayMs));
    return {
      ok: true,
      value: {
        assembly: app.assembly,
        collections: trash.collections.map(({ id, name, trackCount, isDefault, deletedAt }) => ({
          id,
          name,
          trackCount,
          ...(isDefault && { isDefault }),
          deletedAt: deletedAt.toISOString(),
          daysLeft: daysLeft(deletedAt),
        })),
        tracks: trash.tracks.map(({ id, entry, collectionId, collectionName, deletedAt }) => ({
          id,
          title: entry.base.title,
          type: entry.type,
          collectionId,
          collectionName,
          deletedAt: deletedAt.toISOString(),
          daysLeft: daysLeft(deletedAt),
        })),
      },
    };
  },
});
