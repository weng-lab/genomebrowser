import "server-only";
import type { LibraryContents } from "../library";
import { searchLibrary, type LibrarySearch } from "../librarySearch";
import { CollectionsError } from "../schema";
import { readLibraryCollectionOnce } from "./libraryFiles";

/** At most this many Library searches run at once on a server; each scans every Library track. */
export const maxLibrarySearches = 4;

/**
 * Library searches for a server, at most `max` at once: one more is refused as `BUSY` rather than
 * queued, as the panel searches again once typing pauses. An aborted search, such as one the
 * panel replaced, stops at once, even while the files are read, freeing its place, and resolves
 * undefined, as no one waits for its answer.
 */
export function createLibrarySearches({
  read = readLibraryCollectionOnce,
  max = maxLibrarySearches,
}: {
  read?: (id: string) => Promise<LibraryContents>;
  max?: number;
} = {}) {
  let running = 0;
  return async function search(
    assembly: string,
    query: string,
    signal: AbortSignal,
  ): Promise<LibrarySearch | undefined> {
    if (running >= max)
      throw new CollectionsError("BUSY", "The Library is busy with other searches. Try again.");
    running += 1;
    try {
      return await searchLibrary(assembly, query, read, signal);
    } catch (error) {
      if (signal.aborted) return undefined;
      throw error;
    } finally {
      running -= 1;
    }
  };
}

/** This server's Library searches. */
export const searchLibraryOnServer = createLibrarySearches();
