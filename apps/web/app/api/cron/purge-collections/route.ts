import { purgeCollectionsTrash } from "../../../../server";
import { isCronRequest } from "../../../../platform/server/cron";

/**
 * The daily job that deletes for good what users deleted from their collections 30 days ago or
 * more. Only the deployment's scheduler may call it.
 */
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response(null, { status: 401 });
  const purged = await purgeCollectionsTrash();
  return Response.json(purged, { headers: { "Cache-Control": "no-store" } });
}
