import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { reorderTracksInputSchema } from "../../../../../../features/collections/schema";

/** Put tracks of the collection together at a place in its order. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/reorder">,
) {
  return respond(async () =>
    (await getCollections()).reorderTracks(
      (await params).id,
      await readBody(request, reorderTracksInputSchema),
    ),
  );
}
