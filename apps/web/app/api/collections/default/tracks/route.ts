import { getCollections } from "../../../../../server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import { saveTracksInputSchema } from "../../../../../features/collections/schema";

/** Save tracks to the assembly's default collection, created on first use. */
export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).saveTracks(await readBody(request, saveTracksInputSchema)),
  );
}
