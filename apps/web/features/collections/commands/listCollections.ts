import { z } from "zod";
import { libraryCollections } from "../library";
import { builtInLast } from "../schema";
import { builtInResult, defineAccountCommand } from "./define";

export const listCollections = defineAccountCommand({
  name: "list_collections",
  description:
    "List the track collections for the session's assembly: first the user's own collections, ending with the two every user has (builtIn), My custom tracks and Default tracks, then the Library, the curated collections the browser ships, by group (such as SCREEN or MOHD). Each collection has an ID, a name, and how many tracks it holds; Library collections also have a description. Use find_collection_tracks to look through a collection's tracks.",
  params: z.strictObject({}),
  result: z.strictObject({
    assembly: z.string(),
    collections: z.array(
      z.strictObject({
        id: z.string(),
        name: z.string(),
        source: z
          .enum(["mine", "library"])
          .describe("mine for the user's own collections, library for the Library's."),
        trackCount: z.number().int(),
        builtIn: builtInResult,
        group: z.string().optional().describe("The Library group, such as ENCODE."),
        description: z.string().optional(),
      }),
    ),
  }),
  async run({ assembly, collections }) {
    const mine = (await collections()).toSorted(builtInLast);
    return {
      ok: true,
      value: {
        assembly,
        collections: [
          ...mine.map(({ id, name, builtIn, tracks }) => ({
            id,
            name,
            source: "mine" as const,
            trackCount: tracks.length,
            ...(builtIn && { builtIn }),
          })),
          ...libraryCollections(assembly).map(({ id, name, description, trackCount, group }) => ({
            id,
            name,
            source: "library" as const,
            trackCount,
            group: group.name,
            ...(description && { description }),
          })),
        ],
      },
    };
  },
});
