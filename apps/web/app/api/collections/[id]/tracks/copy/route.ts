import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { transferTracksInputSchema } from "../../../../../../features/collections/schema";

/** Copy tracks from this collection to the end of a collection, which may be this one. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/copy">,
) {
  return respond(async () =>
    (await getCollections()).copyTracks(
      (await params).id,
      await readBody(request, transferTracksInputSchema),
    ),
  );
}
