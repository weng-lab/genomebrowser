import { getCollections } from "../../../../../../composition/server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { collectionTracksInputSchema } from "../../../../../../features/collections/schema";

/** Take tracks out of the collection. They stay saved. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/remove">,
) {
  return respond(async () =>
    (await getCollections()).removeTracks(
      (await params).id,
      await readBody(request, collectionTracksInputSchema),
    ),
  );
}
