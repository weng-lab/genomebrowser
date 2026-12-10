import { getCollections } from "../../../../../server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import { addTracksInputSchema } from "../../../../../features/collections/schema";

/** Add tracks to the end of the collection. */
export function POST(request: Request, { params }: RouteContext<"/api/collections/[id]/tracks">) {
  return respond(async () =>
    (await getCollections()).addTracks(
      (await params).id,
      await readBody(request, addTracksInputSchema),
    ),
  );
}
