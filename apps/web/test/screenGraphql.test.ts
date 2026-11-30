import { expect, it, vi } from "vitest";
import {
  createScreenGraphql,
  screenGraphqlEndpoint,
} from "../features/browser/server/screenGraphql";

const query = JSON.stringify({ query: "query Genes { gene { name } }" });
const search = (body: BodyInit = query) =>
  new Request("http://localhost/api/screen-graphql", { method: "POST", body });
const signedIn = { userId: async () => "user_1" };

it("relays a signed-in user's search with the app's key and passes the reply through", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response('{"data":{"gene":[]}}', {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  const relay = createScreenGraphql({ identity: signedIn, apiKey: "secret", fetch });

  const reply = await relay(search());
  expect(reply.status).toBe(200);
  expect(reply.headers.get("content-type")).toBe("application/json");
  expect(reply.headers.get("cache-control")).toBe("no-store");
  expect(await reply.json()).toEqual({ data: { gene: [] } });
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(screenGraphqlEndpoint);
  expect(new Headers(init!.headers).get("authorization")).toBe("Bearer secret");
  expect(new TextDecoder().decode(init!.body as ArrayBuffer)).toBe(query);
});

it("refuses signed-out users, a missing key, and oversized queries without calling the gateway", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const signedOut = { userId: async () => null };
  const statusOf = async (relay: ReturnType<typeof createScreenGraphql>, body?: string) =>
    (await relay(search(body))).status;

  expect(
    await statusOf(createScreenGraphql({ identity: signedOut, apiKey: "secret", fetch })),
  ).toBe(401);
  expect(
    await statusOf(createScreenGraphql({ identity: signedIn, apiKey: undefined, fetch })),
  ).toBe(503);
  expect(
    await statusOf(
      createScreenGraphql({ identity: signedIn, apiKey: "secret", fetch }),
      "x".repeat(17 * 1024),
    ),
  ).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
});
