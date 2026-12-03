import { getCollections } from "../../../../../composition/server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import { collectionTracksInputSchema } from "../../../../../features/collections/schema";

/** Add tracks to the collection, skipping those it has. */
export function POST(request: Request, { params }: RouteContext<"/api/collections/[id]/tracks">) {
  return respond(async () =>
    (await getCollections()).addTracks(
      (await params).id,
      await readBody(request, collectionTracksInputSchema),
    ),
  );
}
