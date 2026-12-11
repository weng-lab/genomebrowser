import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { transferTracksInputSchema } from "../../../../../../features/collections/schema";

/** Move tracks from this collection to the end of another, in one transaction. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/move">,
) {
  return respond(async () =>
    (await getCollections()).moveTracks(
      (await params).id,
      await readBody(request, transferTracksInputSchema),
    ),
  );
}
