import { getCollections } from "../../../../../../composition/server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { moveTracksInputSchema } from "../../../../../../features/collections/schema";

/** Move tracks from this collection to another, in one transaction. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/move">,
) {
  return respond(async () =>
    (await getCollections()).moveTracks(
      (await params).id,
      await readBody(request, moveTracksInputSchema),
    ),
  );
}
