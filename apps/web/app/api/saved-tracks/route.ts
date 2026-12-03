import { getCollections } from "../../../composition/server";
import { readBody, respond } from "../../../features/collections/server/http";
import { saveTracksInputSchema } from "../../../features/collections/schema";

/** Save tracks as the signed-in user's own, and add them to a collection when one is named. */
export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).saveTracks(await readBody(request, saveTracksInputSchema)),
  );
}
