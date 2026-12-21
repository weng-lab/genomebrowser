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
 * Lets other work run, and an abort land, between one collection's scan and the next: on the
 * server, right after pending I/O; elsewhere, such as in tests, on the next timer.
 */
const nextTurn = () =>
  new Promise<void>((resolve) => {
    if (typeof setImmediate === "function") setImmediate(resolve);
    else setTimeout(resolve, 0);
  });

/**
 * `promise`, unless `signal` aborts first, which rejects with its reason at once. What `promise`
 * does goes on, as for a shared file read, but no one waits for it.
 */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/**
 * Look through every track of an assembly's Library collections, as agents' searches do: each
 * word of `query` must appear, ignoring case, in a track's title, type, kind, file type, or
 * metadata values.
 * `read` reads a collection's file; rejects when one can't be read. Aborting `signal` stops the
 * search at once while the files are read, or between collections, and rejects with its reason.
 */
export async function searchLibrary(
  assembly: string,
  query: string,
  read: (id: string) => Promise<LibraryContents>,
  signal?: AbortSignal,
): Promise<LibrarySearch> {
  const collections = libraryCollections(assembly);
  const contents = await untilAborted(Promise.all(collections.map(({ id }) => read(id))), signal);
  const found: LibrarySearch["collections"] = [];
  for (const [index, { id, name }] of collections.entries()) {
    signal?.throwIfAborted();
    const tracks = searchTracks(
      contents[index].tracks.map((track) => ({ ...track, collection: { id, name } })),
      { query },
    );
    if (tracks.length > 0)
      found.push({
        id,
        matches: tracks.length,
        ...(tracks.length <= maxSessionTracks && {
          tracks: tracks.map(({ id: trackId, collectionId, entry }) => ({
            id: trackId,
            collectionId,
            entry,
          })),
        }),
      });
    await nextTurn();
  }
  return { collections: found };
}
