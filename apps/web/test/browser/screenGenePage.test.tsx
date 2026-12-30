// @vitest-environment jsdom

import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { createStores } from "../../features/browser/assemblies";
import { screenGeneName } from "../../features/browser/screenGenePage";

const roots: Root[] = [];

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** A gene in SCREEN's GENCODE, by the version it's in. */
type ScreenGene = { version: number; id: string; name: string };

/** Genes in SCREEN's GENCODE versions, as of GENCODE 50 named differently or missing. */
const screenGenes: ScreenGene[] = [
  { version: 40, id: "ENSG00000185591.10", name: "SP1" },
  // Named by its Ensembl ID in SCREEN too, so its page works by that name.
  { version: 40, id: "ENSG00000083622.8", name: "ENSG00000083622" },
  // GENCODE 50's TMEM278.
  { version: 40, id: "ENSG00000255103.6", name: "TMEM88B" },
  { version: 29, id: "ENSG00000280195.1", name: "AC000068.1" },
  // GENCODE 50 gives WASH7P another ID.
  { version: 40, id: "ENSG00000227232.5", name: "WASH7P" },
];

/** Whether a request to the relay is the gene lookup behind a gene's SCREEN button. */
const isGeneLookup = (init: RequestInit | undefined) =>
  /^\s*query Genes\(/.test(JSON.parse(init!.body as string).query);

/**
 * Answers the relay's gene lookups from `screenGenes`, as signed-in users get them. Any other
 * lookup, such as a gene's expression, is unavailable.
 */
function fakeRelay(reply?: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
    if (reply) return reply.clone();
    if (!isGeneLookup(init)) return new Response(null, { status: 503 });
    const { variables } = JSON.parse(init!.body as string) as {
      variables: { idprefix?: [string]; name_prefix?: [string]; version: number };
    };
    const gene = screenGenes
      .filter(({ version }) => version === variables.version)
      .filter(({ id, name }) =>
        variables.idprefix
          ? id.startsWith(variables.idprefix[0])
          : name.startsWith(variables.name_prefix![0]),
      );
    return Response.json({ data: { gene } });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const lookups = (fetch: ReturnType<typeof fakeRelay>) =>
  fetch.mock.calls
    .filter(([, init]) => isGeneLookup(init))
    .map(([, init]) => JSON.parse(init!.body as string).variables);

const signal = new AbortController().signal;

it("names a gene as SCREEN's newest GENCODE does, by its Ensembl ID, so renamed genes still link", async () => {
  const fetch = fakeRelay();
  expect(
    await screenGeneName("GRCh38", { geneId: "ENSG00000255103.2", geneName: "TMEM278" }, signal),
  ).toBe("TMEM88B");
  expect(lookups(fetch)).toEqual([
    { assembly: "grch38", version: 40, limit: 10, idprefix: ["ENSG00000255103"] },
  ]);
  expect(
    await screenGeneName(
      "GRCh38",
      { geneId: "ENSG00000083622.9", geneName: "ENSG00000083622" },
      signal,
    ),
  ).toBe("ENSG00000083622");
});

it("tries SCREEN's older GENCODE, then the gene's exact name, before giving up", async () => {
  fakeRelay();
  expect(
    await screenGeneName("GRCh38", { geneId: "ENSG00000280195.2", geneName: "LINC01234" }, signal),
  ).toBe("AC000068.1");
  expect(
    await screenGeneName("GRCh38", { geneId: "ENSG00000310526.1", geneName: "WASH7P" }, signal),
  ).toBe("WASH7P");
  // A RefSeq track's gene has no Ensembl ID, so only its name is looked up.
  expect(await screenGeneName("GRCh38", { geneId: "NM_138473.3", geneName: "SP1" }, signal)).toBe(
    "SP1",
  );
  // Names that only start the same, like WASH7 for WASH7P, aren't the gene.
  const fetch = fakeRelay();
  expect(
    await screenGeneName("GRCh38", { geneId: "ENSG00000303057.1", geneName: "WASH7" }, signal),
  ).toBeUndefined();
  expect(
    lookups(fetch).map(({ version, idprefix }) => [version, idprefix ? "id" : "name"]),
  ).toEqual([
    [40, "id"],
    [29, "id"],
    [40, "name"],
    [29, "name"],
  ]);
});

it("looks mouse genes up in GENCODE M25, the version SCREEN's mm10 pages use", async () => {
  const fetch = fakeRelay();
  await screenGeneName("mm10", { geneId: "ENSMUSG00000027168.22", geneName: "Pax6" }, signal);
  expect(lookups(fetch).map(({ assembly, version }) => [assembly, version])).toEqual([
    ["mm10", 25],
    ["mm10", 25],
  ]);
});

it.each([
  ["signed out", new Response(null, { status: 401 })],
  ["without SCREEN's key", new Response(null, { status: 503 })],
  ["when SCREEN fails", new Response(null, { status: 502 })],
])("finds no gene page %s, after one lookup", async (_case, reply) => {
  const fetch = fakeRelay(reply);
  expect(
    await screenGeneName("GRCh38", { geneId: "ENSG00000185591.10", geneName: "SP1" }, signal),
  ).toBeUndefined();
  expect(lookups(fetch)).toHaveLength(1);
});

/** A gene's details as a session's browser shows them for `assemblyId`'s gene track. */
function geneDetailsElement(assemblyId: string, geneId: string, geneName: string) {
  const { useTrackStore } = createStores(assemblyId)!;
  const Details = useTrackStore.getState().registry.get("gene").detailsComponent as ComponentType<{
    item: unknown;
    context: unknown;
  }>;
  const context = {
    type: "gene",
    base: { id: "track", title: "Track", display: "dense", height: 12, color: "#4b9560" },
    config: {},
    metadata: {},
  };
  const feature = { kind: "gene", geneId, geneName, chromosome: "chr12", start: 0, end: 1 };
  return (
    <Details item={{ kind: "gene", feature: { ...feature, transcripts: [] } }} context={context} />
  );
}

/** The SCREEN button across from the gene's name, or null. */
const screenButton = (page: ParentNode) =>
  page.querySelector<HTMLAnchorElement>('h2 + a[aria-label="Open in SCREEN (opens in a new tab)"]');

it("shows a gene's SCREEN button once SCREEN is found to have it, opening the page under SCREEN's name", async () => {
  const fetch = fakeRelay();
  const first = new DOMParser().parseFromString(
    renderToStaticMarkup(geneDetailsElement("hg38", "ENSG00000255103.2", "TMEM278")),
    "text/html",
  );
  expect(screenButton(first)).toBeNull();

  (
    globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  roots.push(root);
  await act(async () => root.render(geneDetailsElement("hg38", "ENSG00000255103.2", "TMEM278")));
  await vi.waitFor(() => expect(screenButton(container)).not.toBeNull());
  expect(screenButton(container)?.href).toBe("https://screen.wenglab.org/GRCh38/gene/TMEM88B");

  // A gene SCREEN doesn't have shows no button rather than one opening a page SCREEN can't find.
  fetch.mockClear();
  await act(async () =>
    root.render(geneDetailsElement("hg38", "ENSG00000303057.1", "ENSG00000303057")),
  );
  expect(screenButton(container)).toBeNull();
  await vi.waitFor(() => expect(lookups(fetch)).toHaveLength(4));
  await act(async () => {});
  expect(screenButton(container)).toBeNull();
});
