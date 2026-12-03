import { getCollections } from "../../../../composition/server";
import { readBody, respond } from "../../../../features/collections/server/http";
import { deleteTracksInputSchema } from "../../../../features/collections/schema";

/** Delete saved tracks and take them out of every collection. */
export function POST(request: Request) {
  return respond(async () => {
    const ids = await (
      await getCollections()
    ).deleteTracks(await readBody(request, deleteTracksInputSchema));
    return { ids };
  });
}
