import { z } from "zod";
import { collectionNameSchema } from "../schema";
import {
  collectionSummary,
  collectionSummarySchema,
  defineAccountCommand,
  userCollection,
} from "./define";

export const renameCollection = defineAccountCommand({
  name: "rename_collection",
  description:
    "Rename one of the user's collections. My custom tracks, Default tracks, and Library collections can't be renamed. Names need not be unique. Returns the collection with its new name.",
  params: z.strictObject({
    collectionId: z
      .string()
      .min(1)
      .describe("The ID of one of the user's collections from list_collections."),
    name: collectionNameSchema.describe("The collection's new name."),
  }),
  result: z.strictObject({ collection: collectionSummarySchema }),
  async run(app, { collectionId, name }) {
    const known = await userCollection(app, collectionId);
    if (!known.ok) return known;
    const renamed = await app.renameCollection(collectionId, name);
    if (!renamed.ok) return renamed;
    return { ok: true, value: { collection: collectionSummary(renamed.value) } };
  },
});
