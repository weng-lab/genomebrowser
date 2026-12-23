import { getCollections } from "../../../../../server";
import { readBody, respond } from "../../../../../features/collections/server/http";
import { trashItemsInputSchema } from "../../../../../features/collections/schema";

/** Bring deleted collections and tracks back where they were. */
export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).restore(await readBody(request, trashItemsInputSchema)),
  );
}
