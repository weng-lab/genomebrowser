import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { editTrackInputSchema } from "../../../../../../features/collections/schema";

/** Replace the track's entry. Other collections and sessions keep their own copies. */
export function PUT(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/[trackId]">,
) {
  return respond(async () => {
    const { id, trackId } = await params;
    return (await getCollections()).editTrack(
      id,
      trackId,
      await readBody(request, editTrackInputSchema),
    );
  });
}
