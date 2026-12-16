import { readAssembly, respond } from "../../../../features/collections/server/http";
import { readLibraryCollectionOnce } from "../../../../features/collections/server/libraryFiles";
import {
  maxLibraryQueryLength,
  searchLibrary,
} from "../../../../features/collections/librarySearch";
import { CollectionsError } from "../../../../features/collections/schema";

/**
 * What `?query=` finds in the Library's collections for `?assembly=`. The Library is open to
 * everyone, so it needs no account.
 */
export function GET(request: Request) {
  return respond(async () => {
    const assembly = readAssembly(request);
    const query = new URL(request.url).searchParams.get("query")?.trim() ?? "";
    if (!query) throw new CollectionsError("INVALID_INPUT", "Name something to search for");
    if (query.length > maxLibraryQueryLength)
      throw new CollectionsError(
        "INVALID_INPUT",
        `Searches are limited to ${maxLibraryQueryLength} characters`,
      );
    return searchLibrary(assembly, query, readLibraryCollectionOnce);
  });
}
