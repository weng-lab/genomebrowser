import { findLibraryOrigins } from "../../../../features/collections/library";
import { readBody, respond } from "../../../../features/collections/server/http";
import { libraryOriginsInputSchema } from "../../../../features/collections/schema";

/**
 * Which Library tracks show a session's files, so saving its tracks records where they came from
 * without the browser loading the whole Library. The Library is public, so anyone may ask.
 */
export function POST(request: Request) {
  return respond(async () => {
    const { assembly, files } = libraryOriginsInputSchema.parse(
      await readBody(request, libraryOriginsInputSchema),
    );
    return { origins: await findLibraryOrigins(assembly, files) };
  });
}
