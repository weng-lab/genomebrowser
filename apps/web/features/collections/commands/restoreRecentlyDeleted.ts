import { z } from "zod";
import { maxTracksPerRequest } from "../schema";
import { collectionSummary, collectionSummarySchema, defineAccountCommand } from "./define";

const list = new Intl.ListFormat("en-US");
const ids = (what: string) =>
  z
    .array(z.string().min(1))
    .max(maxTracksPerRequest)
    .optional()
    .describe(`IDs of ${what} from list_recently_deleted.`);

export const restoreRecentlyDeleted = defineAccountCommand({
  name: "restore_recently_deleted",
  description:
    "Bring back collections and tracks from Recently deleted, as Restore on the Collections page does. A collection comes back with the tracks it held; a track goes back to its place in its collection. A deleted default collection comes back as an ordinary one if the user has a default collection again. Returns the collections that came back or got tracks back.",
  params: z.strictObject({
    collectionIds: ids("deleted collections"),
    trackIds: ids("removed tracks"),
  }),
  result: z.strictObject({ collections: z.array(collectionSummarySchema) }),
  async run(app, { collectionIds = [], trackIds = [] }) {
    if (collectionIds.length + trackIds.length === 0)
      return { ok: false, code: "INVALID_PARAMS", error: "Give collectionIds or trackIds." };
    const trash = await app.trash();
    const deleted = new Set([
      ...trash.collections.map(({ id }) => id),
      ...trash.tracks.map(({ id }) => id),
    ]);
    const missing = [...collectionIds, ...trackIds].filter((id) => !deleted.has(id));
    if (missing.length > 0)
      return {
        ok: false,
        code: "NOT_FOUND",
        error: `Recently deleted for ${app.assembly} has nothing with the ID ${list.format(missing)}. Use IDs from list_recently_deleted.`,
      };
    const restored = await app.restore({
      collectionIds: [...new Set(collectionIds)],
      trackIds: [...new Set(trackIds)],
    });
    if (!restored.ok) return restored;
    return { ok: true, value: { collections: restored.value.collections.map(collectionSummary) } };
  },
});
