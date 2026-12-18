import { maxLibraryQueryLength } from "../../../../features/collections/librarySearch";
import { CollectionsError } from "../../../../features/collections/schema";
import { readAssembly, respond } from "../../../../features/collections/server/http";
import { searchLibraryOnServer } from "../../../../features/collections/server/librarySearch";

/**
 * What `?query=` finds in the Library's collections for `?assembly=`. The Library is open to
 * everyone, so it needs no account. A few searches run at once per server; another is refused
 * (429), and one whose client goes away stops.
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
    return searchLibraryOnServer(assembly, query, request.signal);
  });
}
