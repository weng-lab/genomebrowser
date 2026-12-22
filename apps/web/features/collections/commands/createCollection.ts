import { z } from "zod";
import { collectionNameSchema } from "../schema";
import { collectionSummary, collectionSummarySchema, defineAccountCommand } from "./define";

export const createCollection = defineAccountCommand({
  name: "create_collection",
  description:
    "Create an empty collection of the user's for the session's assembly. Names need not be unique. To make a collection with tracks in one step, give newCollectionName to save_session_tracks or copy_collection_tracks instead. Returns the new collection's ID and name.",
  params: z.strictObject({ name: collectionNameSchema.describe("The collection's name.") }),
  result: z.strictObject({ collection: collectionSummarySchema }),
  async run(app, { name }) {
    const created = await app.createCollection(name);
    if (!created.ok) return created;
    return { ok: true, value: { collection: collectionSummary(created.value) } };
  },
});
