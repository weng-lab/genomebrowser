import "server-only";
import { readLibraryCollection, type LibraryContents } from "../library";

/** Library collections the server has read, by ID, so it parses each file once. */
const readCollections = new Map<string, Promise<LibraryContents>>();

/**
 * A Library collection's tracks, read once per server for agents' commands and the Library
 * search. Rejects when the file can't be read.
 */
export function readLibraryCollectionOnce(id: string): Promise<LibraryContents> {
  let read = readCollections.get(id);
  if (!read) {
    read = readLibraryCollection(id);
    readCollections.set(id, read);
    // Forgotten on failure, so the next read tries again. IDs the index doesn't list fail, so
    // the cache holds only Library collections.
    void read.catch(() => readCollections.delete(id));
  }
  return read;
}
