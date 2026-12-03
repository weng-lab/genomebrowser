import { getCollections } from "../../../composition/server";
import { readAssembly, readBody, respond } from "../../../features/collections/server/http";
import { createCollectionInputSchema } from "../../../features/collections/schema";

/** The signed-in user's saved tracks and collections for `?assembly=`. */
export function GET(request: Request) {
  return respond(async () => (await getCollections()).list(readAssembly(request)));
}

export function POST(request: Request) {
  return respond(async () =>
    (await getCollections()).create(await readBody(request, createCollectionInputSchema)),
  );
}
