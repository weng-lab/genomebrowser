import "server-only";
import type { CollectionsAccountApp } from "../commands";
import { readLibraryCollectionOnce } from "./libraryFiles";
import type { Collections } from "./collections";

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
