import "server-only";
import type { Identity } from "../../account/server/identity";

/** The lab's GraphQL gateway, which the browser's search, such as for genes, reads. */
export const screenGraphqlEndpoint = "https://screen.api.wenglab.org/graphql";

/** Searches are small queries; anything larger is refused before it reaches the gateway. */
const maxQueryBytes = 16 * 1024;

type ScreenGraphqlOptions = {
  identity: Identity;
  /** The gateway's key, kept on the server. Without one, every search is refused. */
  apiKey: string | undefined;
  fetch?: typeof globalThis.fetch;
};

/**
 * Relays signed-in users' GraphQL searches to the lab's gateway with the app's key, so the key
 * never reaches the page and the gateway cannot be used through the app without an account.
 * The gateway's reply passes through unchanged.
 */
export function createScreenGraphql({
  identity,
  apiKey,
  fetch = globalThis.fetch,
}: ScreenGraphqlOptions) {
  return async function relay(request: Request): Promise<Response> {
    const headers = { "Cache-Control": "no-store" };
    const refuse = (status: number, message: string) =>
      Response.json({ message }, { status, headers });
    if (!(await identity.userId())) return refuse(401, "Sign in to search");
    if (!apiKey) return refuse(503, "Search is not configured");
    const body = await request.arrayBuffer();
    if (body.byteLength > maxQueryBytes) return refuse(413, "Search queries are limited to 16 KB");

    const reply = await fetch(screenGraphqlEndpoint, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body,
      cache: "no-store",
    });
    const contentType = reply.headers.get("content-type");
    return new Response(reply.body, {
      status: reply.status,
      headers: contentType ? { ...headers, "content-type": contentType } : headers,
    });
  };
}
