import { expect, it, vi } from "vitest";
import {
  createScreenGraphql,
  screenGraphqlEndpoint,
} from "../features/browser/server/screenGraphql";

// What `@weng-lab/ui-components` sends for a gene, with its query text shortened.
const geneSearch = {
  query: "query Genes($name_prefix: [String!]) { gene { name } }",
  variables: {
    assembly: "grch38",
    name_prefix: "SOX2",
    version: 40,
    limit: 3,
    includealiassearch: true,
  },
};
const query = JSON.stringify(geneSearch);
const search = (body: BodyInit = query) =>
  new Request("http://localhost/api/screen-graphql", { method: "POST", body });
const signedIn = { userId: async () => "user_1" };

it("relays a signed-in user's gene search with the app's key and passes the reply through", async () => {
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
  const sent = JSON.parse(init!.body as string);
  // The relay sends its own gene query, never the page's text, with the page's variables.
  expect(sent.query).toMatch(/^\s*query Genes\(/);
  expect(sent.query).toContain("gene(");
  expect(sent.query).not.toBe(geneSearch.query);
  expect(sent.variables).toEqual(geneSearch.variables);
});

it("refuses anything but a gene search before the key is used", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const relay = createScreenGraphql({ identity: signedIn, apiKey: "secret", fetch });
  const statusOf = async (body: unknown) =>
    (await relay(search(typeof body === "string" ? body : JSON.stringify(body)))).status;
  const withVariables = (variables: Record<string, unknown>) => ({
    ...geneSearch,
    variables: { ...geneSearch.variables, ...variables },
  });

  expect(await statusOf("not json")).toBe(400);
  expect(await statusOf({ query: "mutation Genes($x: Int) { delete }", variables: {} })).toBe(400);
  expect(await statusOf({ ...geneSearch, query: "query Users { users { email } }" })).toBe(400);
  expect(await statusOf({ query: geneSearch.query })).toBe(400);
  expect(await statusOf(withVariables({ assembly: "hg19" }))).toBe(400);
  expect(await statusOf(withVariables({ idprefix: "ENSG00000181449" }))).toBe(400);
  expect(await statusOf(withVariables({ name_prefix: "" }))).toBe(400);
  expect(await statusOf(withVariables({ limit: 10_000 }))).toBe(400);
  expect(await statusOf(withVariables({ accession: "EH38E0000001" }))).toBe(400);
  expect(fetch).not.toHaveBeenCalled();

  // An Ensembl ID searches in place of a name.
  fetch.mockResolvedValue(Response.json({ data: { gene: [] } }));
  expect(
    await statusOf(withVariables({ name_prefix: undefined, idprefix: "ENSG00000181449" })),
  ).toBe(200);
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
