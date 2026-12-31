import { getCollections } from "../../../../server";
import { readBody, respond } from "../../../../features/collections/server/http";
import { renameCollectionInputSchema } from "../../../../features/collections/schema";

/** Resolve the assembly of the signed-in user's collection for a direct link. */
export function GET(_request: Request, { params }: RouteContext<"/api/collections/[id]">) {
  return respond(async () => (await getCollections()).assemblyOf((await params).id));
}

/** Rename the collection. */
export function PATCH(request: Request, { params }: RouteContext<"/api/collections/[id]">) {
  return respond(async () =>
    (await getCollections()).rename(
      (await params).id,
      await readBody(request, renameCollectionInputSchema),
    ),
  );
}

/** Move the collection, with its tracks, to Recently deleted. */
export function DELETE(_request: Request, { params }: RouteContext<"/api/collections/[id]">) {
  return respond(async () => (await getCollections()).remove((await params).id));
}
