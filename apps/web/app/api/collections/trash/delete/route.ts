import { getCollections } from "../../../../../server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import { trashItemsInputSchema } from "../../../../../features/collections/schema";

/** Delete collections and tracks in Recently deleted for good. */
export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).deleteForever(await readBody(request, trashItemsInputSchema)),
  );
}
