import { z } from "zod";
import { metadataValueSchema } from "../../browser/commands/trackMetadataSchema";
import { libraryCollections } from "../library";
import { maxListedValues, searchTracks, summarizeFields, type SearchedTrack } from "../search";
import { defineAccountCommand } from "./define";

export const findCollectionTracks = defineAccountCommand({
  name: "find_collection_tracks",
  description: `Look through the tracks of one collection, or of every collection for the session's assembly, the user's and the Library's. Narrow the search with query words, metadata values, or both; a track must match all of them. Returns how many tracks match, one page of them (each with its ID, collection, title, type, and metadata), and the metadata fields of every match: how many matches have each field, and, for fields with at most ${maxListedValues} values, each value and how many matches hold it. Use those fields and values to narrow the search rather than paging through many tracks; search without filters to see a collection's fields. Pass the track IDs to add_collection_tracks to add them to the session.`,
  params: z.strictObject({
    collectionId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "A collection ID from list_collections. Omit to look through every collection for the session's assembly.",
      ),
    query: z
      .string()
      .max(500)
      .optional()
      .describe(
        'Words that must each appear, ignoring case, in a track\'s title, type, kind (such as Signal or Regions), file type (such as BigWig or BigBed), or metadata values, such as "liver H3K27ac".',
      ),
    metadata: z
      .record(z.string().min(1).max(100), metadataValueSchema)
      .optional()
      .describe(
        'Values metadata fields must hold, such as { "Assay": "ChIP-seq", "Target": "CTCF" }. Field names and text values match ignoring case.',
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("How many matching tracks to return, 25 if omitted."),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe("How many matching tracks to skip, to page through them."),
  }),
  result: z.strictObject({
    total: z.number().int().describe("How many tracks match."),
    tracks: z.array(
      z.strictObject({
        id: z.string(),
        collectionId: z.string(),
        collection: z.string().describe("The collection's name."),
        title: z.string(),
        type: z.string(),
        metadata: z.record(z.string(), metadataValueSchema),
      }),
    ),
    fields: z.array(
      z.strictObject({
        name: z.string(),
        tracks: z.number().int().describe("How many matching tracks have the field."),
        distinctValues: z.number().int(),
        values: z
          .array(z.strictObject({ value: metadataValueSchema, tracks: z.number().int() }))
          .optional()
          .describe(`Each value and how many matching tracks hold it, most first.`),
      }),
    ),
  }),
  async run({ assembly, collections, readLibrary }, { collectionId, limit, offset, ...search }) {
    const library = libraryCollections(assembly).filter(
      ({ id }) => collectionId === undefined || id === collectionId,
    );
    const mine =
      collectionId !== undefined && library.length > 0
        ? []
        : (await collections())
            .filter(({ id }) => collectionId === undefined || id === collectionId)
            .toSorted((a, b) => Number(a.isDefault) - Number(b.isDefault));
    if (collectionId !== undefined && mine.length === 0 && library.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: `No ${assembly} collection has the ID ${collectionId}. Use an ID from list_collections.`,
      };
    }
    const read = await Promise.all(library.map(({ id }) => readLibrary(id)));
    const tracks: SearchedTrack[] = [
      ...mine.flatMap(({ id, name, tracks }) =>
        tracks.map((track) => ({ id: track.id, collection: { id, name }, entry: track.entry })),
      ),
      ...library.flatMap(({ id, name }, index) =>
        read[index].tracks.map((track) => ({
          id: track.id,
          collection: { id, name },
          entry: track.entry,
        })),
      ),
    ];
    const found = searchTracks(tracks, search);
    return {
      ok: true,
      value: {
        total: found.length,
        tracks: found.slice(offset, offset + limit).map(({ id, collection, entry }) => ({
          id,
          collectionId: collection.id,
          collection: collection.name,
          title: entry.base.title,
          type: entry.type,
          metadata: entry.metadata ?? {},
        })),
        fields: summarizeFields(found),
      },
    };
  },
});
