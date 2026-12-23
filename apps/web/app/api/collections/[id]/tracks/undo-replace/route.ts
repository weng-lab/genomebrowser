import { getCollections } from "../../../../../../server";
import { readBody, respond } from "../../../../../../features/collections/server/http";
import { undoReplaceInputSchema } from "../../../../../../features/collections/schema";

/** Take back a replacement of the collection's tracks: all of it or, when the old ones don't fit, none. */
export function POST(
  request: Request,
  { params }: RouteContext<"/api/collections/[id]/tracks/undo-replace">,
) {
  return respond(async () =>
    (await getCollections()).undoReplace(
      (await params).id,
      await readBody(request, undoReplaceInputSchema),
    ),
  );
}
