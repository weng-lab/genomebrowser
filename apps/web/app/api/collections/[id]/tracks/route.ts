import { getCollections } from "../../../../../server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import {
  addTracksInputSchema,
  editTracksInputSchema,
} from "../../../../../features/collections/schema";

/** Add tracks to the end of the collection. */
export function POST(request: Request, { params }: RouteContext<"/api/collections/[id]/tracks">) {
  return respond(async () =>
    (await getCollections()).addTracks(
      (await params).id,
      await readBody(request, addTracksInputSchema),
    ),
  );
}

/** Replace the collection's tracks with new ones. Those it held go to Recently deleted. */
export function PUT(request: Request, { params }: RouteContext<"/api/collections/[id]/tracks">) {
  return respond(async () =>
    (await getCollections()).replaceTracks(
      (await params).id,
      await readBody(request, addTracksInputSchema),
    ),
  );
}

/** Change fields of tracks. Other collections and sessions keep their own copies. */
export function PATCH(request: Request, { params }: RouteContext<"/api/collections/[id]/tracks">) {
  return respond(async () =>
    (await getCollections()).editTracks(
      (await params).id,
      await readBody(request, editTracksInputSchema),
    ),
  );
}
