import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { removeTracksInputSchema } from "../../../../../../features/collections/schema";

/** Move tracks of the collection to Recently deleted, or delete them for good. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/remove">,
) {
  return respond(async () =>
    (await getCollections()).removeTracks(
      (await params).id,
      await readBody(request, removeTracksInputSchema),
    ),
  );
}
