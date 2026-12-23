import { z } from "zod";
import { metadataValueSchema } from "../../browser/commands/trackMetadataSchema";
import { trackUrls } from "../../browser/trackUrls";
import { libraryCollections } from "../library";
import { builtInLast } from "../schema";
import { maxListedValues, searchTracks, summarizeFields, type SearchedTrack } from "../search";
import { trackFile } from "../trackFile";
import { defineAccountCommand } from "./define";

export const findCollectionTracks = defineAccountCommand({
  name: "find_collection_tracks",
  description: `Look through the tracks of one collection, or of every collection for the session's assembly, the user's and the Library's. Narrow the search with query words, metadata values, or both; a track must match all of them. Returns how many tracks match, one page of them (each with its ID, collection, title, type, and metadata), and the metadata fields of every match: how many matches have each field, and, for fields with at most ${maxListedValues} values, each value and how many matches hold it. Use those fields and values to narrow the search rather than paging through many tracks; search without filters to see a collection's fields. Each track lists its file URLs; with sameFile, only tracks that show the same files as another match are returned, copies next to each other. Pass the track IDs to add_collection_tracks to add them to the session, or to get_collection_tracks for every setting.`,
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
    sameFile: z
      .boolean()
      .optional()
      .describe(
        "Only tracks that show the same files (same type and URLs) as another matching track, such as copies of one file under different titles. Copies come next to each other and share a sameFileGroup. Combine with collectionId to check one collection.",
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
        urls: z
          .record(z.string(), z.string())
          .describe(
            'The URLs of the files it shows, by setting, such as { "url": "https://…" }, as sameFile compares them. Other URLs, such as a BAM index, are in get_collection_tracks\' config.',
          ),
        sameFileGroup: z
          .number()
          .int()
          .optional()
          .describe("With sameFile, which group of copies of one file it belongs to, from 1."),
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
  async run(
    { assembly, collections, readLibrary },
    { collectionId, sameFile, limit, offset, ...search },
  ) {
    const library = libraryCollections(assembly).filter(
      ({ id }) => collectionId === undefined || id === collectionId,
    );
    const mine =
      collectionId !== undefined && library.length > 0
        ? []
        : (await collections())
            .filter(({ id }) => collectionId === undefined || id === collectionId)
            .toSorted(builtInLast);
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
    const matched = searchTracks(tracks, search);
    const groups = sameFile ? copiesOfOneFile(matched) : undefined;
    const found = groups ? groups.flat() : matched;
    const group = new Map(groups?.flatMap((copies, index) => copies.map((t) => [t, index + 1])));
    return {
      ok: true,
      value: {
        total: found.length,
        tracks: found.slice(offset, offset + limit).map((track) => ({
          id: track.id,
          collectionId: track.collection.id,
          collection: track.collection.name,
          title: track.entry.base.title,
          type: track.entry.type,
          urls: trackUrls(track.entry.config),
          ...(group.has(track) && { sameFileGroup: group.get(track) }),
          metadata: track.entry.metadata ?? {},
        })),
        fields: summarizeFields(found),
      },
    };
  },
});

/** The tracks that show the same files as another, in groups of copies, in the order found. */
function copiesOfOneFile<T extends SearchedTrack>(tracks: readonly T[]): T[][] {
  const byFile = new Map<string, T[]>();
  for (const track of tracks) {
    const file = trackFile(track.entry);
    if (file === undefined) continue;
    const copies = byFile.get(file);
    if (copies) copies.push(track);
    else byFile.set(file, [track]);
  }
  return [...byFile.values()].filter((copies) => copies.length > 1);
}
