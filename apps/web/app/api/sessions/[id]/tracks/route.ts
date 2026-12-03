import { getCollectionSessions } from "../../../../../composition/server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import {
  addTracksToSession,
  sessionTracksInputSchema,
} from "../../../../../features/collections/server/sessionTracks";

/**
 * Add saved or Library tracks to the session, skipping or resetting those it has, and show the
 * change in its open tabs.
 */
export function POST(request: Request, { params }: RouteContext<"/api/sessions/[id]/tracks">) {
  return respond(async () =>
    addTracksToSession(
      await getCollectionSessions(),
      (await params).id,
      await readBody(request, sessionTracksInputSchema),
    ),
  );
}
