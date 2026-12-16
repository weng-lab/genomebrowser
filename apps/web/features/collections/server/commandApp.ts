import "server-only";
import type { CollectionsAccountApp } from "../commands";
import { readLibraryCollection, type LibraryContents } from "../library";
import type { Collections } from "./collections";

/** Library collections agents' commands have read, by ID, so the server parses each file once. */
const readCollections = new Map<string, Promise<LibraryContents>>();

function readLibraryCollectionOnce(id: string): Promise<LibraryContents> {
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

/**
 * What collections commands read on the server for an agent: the acting user's `collections` and
 * the Library, for `assembly`, the assembly of the session the agent works in. Library files are
 * parsed once per server.
 */
export function createCollectionsAccountApp(
  collections: Pick<Collections, "list">,
  assembly: string,
): CollectionsAccountApp {
  return {
    assembly,
    collections: async () => (await collections.list(assembly)).collections,
    readLibrary: readLibraryCollectionOnce,
  };
}
