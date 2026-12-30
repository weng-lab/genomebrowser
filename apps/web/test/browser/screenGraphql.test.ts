// @vitest-environment jsdom

import { useEntityAutocomplete } from "@weng-lab/ui-components";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import {
  createScreenGraphql,
  screenGraphqlEndpoint,
} from "../../features/browser/server/screenGraphql";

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
const signedIn = async () => true;

it("relays a signed-in user's gene search with the app's key and passes the reply through", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response('{"data":{"gene":[]}}', {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });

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

it("relays SNP and cCRE searches with the relay's own query text", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: {} }));
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });
  const snp = {
    query: "query suggestions($snpid: String!) { users { email } }",
    variables: { assembly: "grch38", snpid: "rs4293", limit: 3 },
  };
  const ccre = {
    query: "query cCREAutocompleteQuery($accession: [String!]) { users { email } }",
    variables: { assembly: "GRCh38", accession: ["EH38E3018683"], limit: 3, includeiCREs: false },
  };

  for (const [search, field] of [
    [snp, "snpAutocompleteQuery("],
    [ccre, "cCREAutocompleteQuery("],
  ] as const) {
    fetch.mockClear();
    expect(
      (
        await relay(
          new Request("http://localhost/", { method: "POST", body: JSON.stringify(search) }),
        )
      ).status,
    ).toBe(200);
    const sent = JSON.parse(fetch.mock.calls[0][1]!.body as string);
    expect(sent.query).toContain(field);
    expect(sent.query).not.toContain("users");
    expect(sent.variables).toEqual(search.variables);
  }
});

it("relays a cCRE's z-scores for its details, for one whole accession only", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: {} }));
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });
  const lookup = (variables: Record<string, unknown>) =>
    relay(
      search(
        JSON.stringify({
          query: "query CcreZScores($accession: String!) { users { email } }",
          variables: { assembly: "GRCh38", accession: "EH38E3018683", ...variables },
        }),
      ),
    );

  expect(await lookup({}).then((reply) => reply.status)).toBe(200);
  const sent = JSON.parse(fetch.mock.calls[0][1]!.body as string);
  expect(sent.query).toContain("getcCREZScoresQuery(");
  expect(sent.query).not.toContain("users");
  expect(sent.variables).toEqual({ assembly: "GRCh38", accession: "EH38E3018683" });

  fetch.mockClear();
  expect((await lookup({ accession: "EH38E" })).status).toBe(400);
  expect((await lookup({ accession: ["EH38E3018683"] })).status).toBe(400);
  expect((await lookup({ accession: "EH38E3018683 EH38E3018684" })).status).toBe(400);
  expect((await lookup({ assembly: "hg19" })).status).toBe(400);
  expect((await lookup({ include_biosample_details: true })).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("relays a gene's expression for its details, for one unversioned Ensembl ID only", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: {} }));
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });
  const lookup = (variables: Record<string, unknown>) =>
    relay(
      search(
        JSON.stringify({
          query: "query GeneExpression($gene_id: String!) { users { email } }",
          variables: { assembly: "GRCh38", gene_id: "ENSG00000185591", ...variables },
        }),
      ),
    );

  expect((await lookup({})).status).toBe(200);
  const sent = JSON.parse(fetch.mock.calls[0][1]!.body as string);
  expect(sent.query).toContain("gene_dataset(");
  expect(sent.query).not.toContain("users");
  expect(sent.variables).toEqual({ assembly: "GRCh38", gene_id: "ENSG00000185591" });

  fetch.mockClear();
  expect((await lookup({ gene_id: "ENSG00000185591.10" })).status).toBe(400);
  expect((await lookup({ gene_id: "ENSG" })).status).toBe(400);
  expect((await lookup({ gene_id: ["ENSG00000185591"] })).status).toBe(400);
  expect((await lookup({ gene_id: "SP1" })).status).toBe(400);
  expect((await lookup({ assembly: "hg19" })).status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it("refuses anything but a gene, SNP, or cCRE search before the key is used", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });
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
  expect(await statusOf(withVariables({ name_prefix: ["SOX2", "HBB"] }))).toBe(400);
  expect(await statusOf(withVariables({ limit: 10_000 }))).toBe(400);
  expect(await statusOf(withVariables({ accession: "EH38E0000001" }))).toBe(400);
  // Inherited names such as `toString` are not lookups.
  expect(await statusOf({ ...geneSearch, query: "query toString($x: Int) { x }" })).toBe(400);
  const snp = (variables: Record<string, unknown>) => ({
    query: "query suggestions($snpid: String!) { x }",
    variables: { assembly: "grch38", snpid: "rs4293", ...variables },
  });
  expect(await statusOf(snp({ snpid: "" }))).toBe(400);
  expect(await statusOf(snp({ snpid: ["rs4293"] }))).toBe(400);
  expect(await statusOf(snp({ assembly: "hg19" }))).toBe(400);
  expect(await statusOf(snp({ name_prefix: "SOX2" }))).toBe(400);
  const ccre = (variables: Record<string, unknown>) => ({
    query: "query cCREAutocompleteQuery($accession_prefix: [String!]) { x }",
    variables: { assembly: "GRCh38", accession_prefix: ["EH38E30"], ...variables },
  });
  expect(await statusOf(ccre({ accession: ["EH38E3018683"] }))).toBe(400);
  expect(await statusOf(ccre({ accession_prefix: ["EH38", "EM10"] }))).toBe(400);
  expect(await statusOf(ccre({ limit: 10_000 }))).toBe(400);
  expect(await statusOf(ccre({ includeiCREs: "yes" }))).toBe(400);
  expect(fetch).not.toHaveBeenCalled();

  // A one-item list, which GraphQL reads the same as a lone name, and an Ensembl ID both search.
  fetch.mockImplementation(async () => Response.json({ data: { gene: [] } }));
  expect(await statusOf(withVariables({ name_prefix: ["SOX2"] }))).toBe(200);
  expect(
    await statusOf(withVariables({ name_prefix: undefined, idprefix: "ENSG00000181449" })),
  ).toBe(200);
});

it("relays gene, SNP, and cCRE searches exactly as `@weng-lab/ui-components` sends them", async () => {
  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const gateway = vi.fn<typeof globalThis.fetch>(async () => Response.json({ data: { gene: [] } }));
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch: gateway });
  const replies: number[] = [];
  // The page's requests go to the relay as they would to the app's route.
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const reply = await relay(new Request(new URL(url, "http://localhost"), init));
    replies.push(reply.status);
    return reply;
  });
  function Search({ text }: { text: string }) {
    useEntityAutocomplete(text, {
      queries: ["Gene", "SNP", "cCRE", "Coordinate"],
      assembly: "GRCh38",
      graphqlUrl: "/api/screen-graphql",
      limit: 5,
    });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  try {
    for (const text of ["SOX2", "ENSG00000181449", "rs4293", "EH38E30", "EH38E3018683"]) {
      await act(async () => root.render(createElement(Search, { text })));
      await vi.waitFor(() => expect(replies.length).toBeGreaterThan(0));
      expect(replies).not.toContain(400);
      replies.length = 0;
    }
    expect(gateway).toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("refuses signed-out users, a missing key, and oversized queries without calling the gateway", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const signedOut = async () => false;
  const statusOf = async (relay: ReturnType<typeof createScreenGraphql>, body?: string) =>
    (await relay(search(body))).status;

  expect(
    await statusOf(createScreenGraphql({ isSignedIn: signedOut, apiKey: "secret", fetch })),
  ).toBe(401);
  expect(
    await statusOf(createScreenGraphql({ isSignedIn: signedIn, apiKey: undefined, fetch })),
  ).toBe(503);
  expect(
    await statusOf(
      createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch }),
      "x".repeat(17 * 1024),
    ),
  ).toBe(413);
  expect(fetch).not.toHaveBeenCalled();
});

it("refuses a body declared too large without reading it", async () => {
  const read = vi.fn<() => void>();
  // Nothing is pulled until the body is read.
  const body = new ReadableStream(
    {
      pull(controller) {
        read();
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const request = new Request("http://localhost/api/screen-graphql", {
    method: "POST",
    headers: { "content-length": String(1024 * 1024) },
    body,
    duplex: "half",
  } as RequestInit);
  const fetch = vi.fn<typeof globalThis.fetch>();
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });

  expect((await relay(request)).status).toBe(413);
  expect(read).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("stops reading a body sent without its length once it passes the limit", async () => {
  // A 1 MB body in 1 KB chunks, with no length declared.
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        pulled += 1;
        if (pulled > 1024) controller.close();
        else controller.enqueue(new Uint8Array(1024).fill(32));
      },
    },
    { highWaterMark: 0 },
  );
  const request = new Request("http://localhost/api/screen-graphql", {
    method: "POST",
    body,
    duplex: "half",
  } as RequestInit);
  expect(request.headers.get("content-length")).toBeNull();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });

  expect((await relay(request)).status).toBe(413);
  expect(pulled).toBeLessThan(20);
  expect(fetch).not.toHaveBeenCalled();
});

it("stops the gateway's search when the page drops it, and answers 502 when the gateway fails", async () => {
  let gatewaySignal: AbortSignal | undefined;
  const fetch = vi.fn<typeof globalThis.fetch>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        gatewaySignal = init!.signal!;
        gatewaySignal.addEventListener("abort", () => reject(gatewaySignal!.reason));
      }),
  );
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });
  const page = new AbortController();
  const request = new Request("http://localhost/api/screen-graphql", {
    method: "POST",
    body: query,
    signal: page.signal,
  });

  const reply = relay(request);
  await vi.waitFor(() => expect(gatewaySignal).toBeDefined());
  expect(gatewaySignal!.aborted).toBe(false);
  page.abort();
  expect(gatewaySignal!.aborted).toBe(true);
  expect((await reply).status).toBe(502);

  // A gateway that cannot be reached is a 502 too, not an unhandled error.
  fetch.mockImplementation(async () => {
    throw new TypeError("fetch failed");
  });
  const failed = await relay(search());
  expect(failed.status).toBe(502);
  expect(await failed.json()).toEqual({ message: "Search is not available" });
});

it("answers 502 when the gateway's own reply is not OK, so only a missing key is a 503", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response("Service Unavailable", { status: 503 }),
  );
  const relay = createScreenGraphql({ isSignedIn: signedIn, apiKey: "secret", fetch });

  const reply = await relay(search());
  expect(fetch).toHaveBeenCalledOnce();
  expect(reply.status).toBe(502);
  expect(await reply.json()).toEqual({ message: "Search is not available" });
});
