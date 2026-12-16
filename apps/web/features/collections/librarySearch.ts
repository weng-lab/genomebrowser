import { z } from "zod";
import { maxSessionTracks } from "../browser/limits";
import { libraryCollections, type LibraryContents } from "./library";
import { trackEntrySchema } from "./schema";
import { searchTracks } from "./search";

/** The longest search the Library answers. */
export const maxLibraryQueryLength = 200;

/**
 * What a search finds in the Library: each collection with tracks that match, how many, and, when
 * they fit a session, the tracks themselves, so a collection too big to list can still offer them.
 */
export const librarySearchSchema = z.strictObject({
  collections: z.array(
    z.strictObject({
      id: z.string(),
      /** How many of its tracks match. */
      matches: z.number().int().min(1),
      /** The tracks that match, when they fit a session. */
      tracks: z
        .array(
          z.strictObject({ id: z.string(), collectionId: z.string(), entry: trackEntrySchema }),
        )
        .optional(),
    }),
  ),
});
export type LibrarySearch = z.infer<typeof librarySearchSchema>;

/**
 * Look through every track of an assembly's Library collections, as agents' searches do: each
 * word of `query` must appear, ignoring case, in a track's title, type, or metadata values.
 * `read` reads a collection's file; rejects when one can't be read.
 */
export async function searchLibrary(
  assembly: string,
  query: string,
  read: (id: string) => Promise<LibraryContents>,
): Promise<LibrarySearch> {
  const collections = libraryCollections(assembly);
  const contents = await Promise.all(collections.map(({ id }) => read(id)));
  return {
    collections: collections.flatMap(({ id, name }, index) => {
      const found = searchTracks(
        contents[index].tracks.map((track) => ({ ...track, collection: { id, name } })),
        { query },
      );
      if (found.length === 0) return [];
      return [
        {
          id,
          matches: found.length,
          ...(found.length <= maxSessionTracks && {
            tracks: found.map(({ id: trackId, collectionId, entry }) => ({
              id: trackId,
              collectionId,
              entry,
            })),
          }),
        },
      ];
    }),
  };
}
