import { getCollectionSessions } from "../../../../composition/server";
import { readBody, respond } from "../../../../features/collections/server/http";
import { deleteSavedTracks } from "../../../../features/collections/server/sessionTracks";
import { deleteTracksInputSchema } from "../../../../features/collections/schema";

/** Delete saved tracks, taking them out of every collection and session. */
export function POST(request: Request) {
  return respond(async () =>
    deleteSavedTracks(
      await getCollectionSessions(),
      await readBody(request, deleteTracksInputSchema),
    ),
  );
}
