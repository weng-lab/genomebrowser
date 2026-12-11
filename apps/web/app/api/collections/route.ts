import { getCollections } from "../../../server";
import { readAssembly, readBody, respond } from "../../../features/collections/server/http";
import { createCollectionInputSchema } from "../../../features/collections/schema";

/** The signed-in user's collections for `?assembly=`, with their tracks. */
export function GET(request: Request) {
  return respond(async () => (await getCollections()).list(readAssembly(request)));
}

/** Create a collection, with tracks when given. */
export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).create(await readBody(request, createCollectionInputSchema)),
  );
}
