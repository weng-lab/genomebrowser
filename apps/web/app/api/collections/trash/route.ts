import { getCollections } from "../../../../server";
import { readAssembly, respond } from "../../../../features/collections/server/http";

/** What the signed-in user deleted for `?assembly=` and can still restore. */
export function GET(request: Request) {
  return respond(async () => (await getCollections()).trash(readAssembly(request)));
}

/** Delete for good everything the signed-in user deleted for `?assembly=`. */
export function DELETE(request: Request) {
  return respond(async () => (await getCollections()).emptyTrash(readAssembly(request)));
}
