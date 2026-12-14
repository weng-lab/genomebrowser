// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { act } from "react";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createTrackStore, hg38, type TrackFetchContext } from "@weng-lab/genomebrowser";
import {
  clinVarModule,
  createClinVarTrackSet,
  type ClinVarConfig,
  type ClinVarDisplay,
} from "@weng-lab/genomebrowser-tracks/clinvar";
import { mountTrack } from "../mountTrack";
import { exportTrackSvg } from "../exportTrackSvg";
import * as filters from "../../src/clinvar/filters";
import * as viewportVariants from "../../src/clinvar/viewportVariants";

const region = { chromosome: "chr17", start: 43_049_999, end: 43_051_000 };
const wide = { ...region, start: 36_000_000, end: 50_000_000 };
const { tracks, trackSets } = createClinVarTrackSet();
const sources = Object.fromEntries(
  ["clinvarMain", "clinvarCnv", "clinvarSubLolly", "clinvarSub"].map((name) => [
    name,
    new Uint8Array(readFileSync(new NodeURL(`../fixtures/clinvar/${name}.bb`, import.meta.url))),
  ]),
);

function requestUrl(input: RequestInfo | URL) {
  return typeof input === "string" ? input : "url" in input ? input.url : input.href;
}

function serveClinVar(files = sources) {
  const request = vi.fn<typeof fetch>(async (input, init) => {
    init?.signal?.throwIfAborted();
    const url = requestUrl(input);
    const source = /([^/]+)\.bb$/.exec(url)?.[1];
    const file = source && files[source];
    if (!file) return new Response(null, { status: 404 });
    const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init?.headers).get("Range") ?? "");
    if (!range) throw new Error("Expected an indexed byte-range request");
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), file.length - 1);
    return new Response(new Uint8Array(file.slice(start, end + 1)), {
      status: 206,
      headers: { "Content-Range": `bytes ${start}-${end}/${file.length}` },
    });
  });
  vi.stubGlobal("fetch", request);
  return request;
}

function context(index: number, target = region): TrackFetchContext<ClinVarConfig> {
  const values = new Map<string, unknown>();
  return {
    track: tracks[index],
    demand: {
      assembly: hg38,
      region: target,
      visibleRegion: target,
      width: 1000,
      basePairDetail: false,
    },
    resources: {
      get: <T,>(key: string) => values.get(key) as T | undefined,
      set: (key, value) => {
        values.set(key, value);
      },
      delete: (key) => {
        values.delete(key);
      },
      clear: () => values.clear(),
    },
  };
}

function mount(index: number, display: ClinVarDisplay, target = region) {
  const { base, config } = tracks[index];
  return mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display }, config },
    region: target,
    assembly: hg38,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("registers and restores one track set with the three independent ClinVar datasets", () => {
  const serialized = JSON.parse(
    JSON.stringify({ tracks, trackSets, hiddenTrackIds: ["clinvarCnv"] }),
  );
  serialized.tracks[0].config.filters.significance = ["PG"];
  const state = createTrackStore({ modules: [clinVarModule], ...serialized }).getState();
  expect(state.trackSets).toMatchObject([
    {
      id: "clinvar",
      title: "ClinVar",
      allowTrackTransfer: false,
      trackIds: ["clinvarMain", "clinvarCnv", "clinvarSubLolly"],
    },
  ]);
  expect(state.hiddenTrackIds).toEqual(["clinvarCnv"]);
  expect(state.getTrack("clinvarMain")?.config).toMatchObject({
    filters: { significance: ["PG"] },
  });
  expect(state.getTrack("clinvarCnv")?.config).toMatchObject({ filters: { significance: [] } });
  expect(state.getTrack("clinvarSubLolly")?.base.display).toBe("full");
});

it("decodes source-specific columns and rejects an incompatible file and an aborted query", async () => {
  const request = serveClinVar();
  const variant = await clinVarModule.fetch(context(0));
  const interpretation = await clinVarModule.fetch(context(2));
  if (variant.kind !== "variants" || interpretation.kind !== "interpretations")
    throw new Error("Expected recorded ClinVar variants and interpretations");
  expect(variant.records[0]).toMatchObject({
    start: 43_050_062,
    end: 43_050_063,
    name: "VCV001879372",
    reserved: "rgb(0,210,0)",
    blockSizes: [1],
    chromStarts: [0],
    _clinSignCode: "LB",
  });
  expect(interpretation.records[0]).toMatchObject({
    start: 43_050_025,
    score: 2,
    lollySize: 5,
    variantIds: [223561],
    subIds: ["SCV000264983.1"],
  });
  const aborted = AbortSignal.abort(new DOMException("Superseded", "AbortError"));
  const calls = request.mock.calls.length;
  await expect(clinVarModule.fetch({ ...context(0), signal: aborted })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(request.mock.calls).toHaveLength(calls);

  serveClinVar({ ...sources, clinvarSubLolly: sources.clinvarSub });
  await expect(clinVarModule.fetch(context(2))).rejects.toThrow("AutoSQL layout");
  serveClinVar({});
  await expect(clinVarModule.fetch(context(0))).rejects.toThrow("404");
});

const modes = ["dense", "squish", "pack", "full"] as const;
it.each(
  ["snvs", "cnvs", "interpretations"].flatMap((name, index) =>
    modes.map((mode) => ({ name, index, mode })),
  ),
)("draws UCSC $name in $mode", async ({ index, name, mode }) => {
  serveClinVar();
  const view = await mount(index, mode);
  const svg = view.container.querySelector("svg");
  if (!svg) throw new Error("ClinVar track did not mount");
  await expect(await exportTrackSvg(svg)).toMatchFileSnapshot(
    `./__snapshots__/clinvar.${name}.${mode}.svg`,
  );
});

it("uses indexed coverage over all bases and describes why filters require zooming", async () => {
  serveClinVar();
  const view = await mount(0, "pack", wide);
  expect(view.container.textContent).toContain("windows over 10 Mb");
  const maximum = Number(
    view.content.querySelector("path[data-coverage-max]")?.getAttribute("data-coverage-max"),
  );
  expect(maximum).toBeGreaterThan(0);
  expect(maximum).toBeLessThan(1);
  await view.update({ config: { filters: { significance: ["LB"] } } });
  expect(view.container.textContent).toContain("Zoom in to apply filters");
  expect(view.content.querySelector("path[data-coverage-max]")).toBeNull();
  await view.setView({ region });
  expect(view.content.querySelectorAll('rect[role="button"]')).toHaveLength(4);
});

it("merges only strictly spanning CNVs after filtering and opens each original annotation", async () => {
  serveClinVar();
  const view = await mount(1, "pack");
  const merged = view.content.querySelector('rect[aria-label="Merged 2 items"]');
  if (!merged) throw new Error("Expected the two spanning CNVs to be merged");
  await view.click(merged);
  const button = [...document.querySelectorAll('[role="dialog"] button')].find((entry) =>
    entry.textContent?.includes("VCV000148363"),
  );
  if (!button) throw new Error("Merged details did not list the source variant");
  await act(async () => (button as HTMLButtonElement).click());
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("copy number gain");
  expect(document.querySelector('[role="dialog"] a')?.getAttribute("href")).toContain("/148363/");
  const close = [...document.querySelectorAll('[role="dialog"] button')].find(
    (entry) => entry.textContent === "Close",
  );
  await act(async () => (close as HTMLButtonElement).click());
  await view.update({ config: { mergeSpannedItems: false } });
  expect(view.content.querySelector('rect[aria-label="Merged 2 items"]')).toBeNull();
  expect(view.content.querySelector('rect[aria-label="VCV000148363"]')).not.toBeNull();
});

it("preserves insertions at both edges and represents overlapping depth in density view", async () => {
  serveClinVar();
  const input = await clinVarModule.fetch(context(0));
  if (input.kind !== "variants") throw new Error("Expected a source variant");
  const { base, config } = tracks[0];
  const row = input.records[0];
  const insertions = [region.start, region.end].map((start, index) => ({
    ...row,
    start,
    end: start,
    _varLen: 0,
    _label: `Insertion ${index + 1}`,
  }));
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "full" }, config },
    data: { kind: "variants", records: insertions },
    region,
    assembly: hg38,
  });
  expect(
    [...view.content.querySelectorAll('rect[role="button"]')].map((rect) => [
      rect.getAttribute("x"),
      rect.getAttribute("width"),
    ]),
  ).toEqual([
    ["0", "1"],
    ["999", "1"],
  ]);
  const crowded = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "full" }, config },
    data: { kind: "variants", records: Array.from({ length: 1001 }, () => row) },
    region,
    assembly: hg38,
  });
  expect(
    crowded.content.querySelector("path[data-coverage-max]")?.getAttribute("data-coverage-max"),
  ).toBe("1001");
});

it("puts the blue interpretation circle's significance and submissions in separate tooltip rows", async () => {
  serveClinVar();
  const view = await mount(2, "full");
  const circle = view.content.querySelector('circle[aria-label="VCV003481908(1)"]');
  if (!circle) throw new Error("Expected the uncertain significance circle");
  await view.hover(circle);

  const significance = [...(view.tooltip?.querySelectorAll("text") ?? [])].find(
    (text) => text.textContent === "Uncertain significance",
  );
  expect(significance?.previousElementSibling?.textContent).toBe("Significance");
  const submissions = significance?.parentElement?.nextElementSibling;
  expect(submissions?.textContent).toBe("Submissions1");
  const source = [...(view.tooltip?.querySelectorAll("text") ?? [])].find(
    (text) => text.textContent === "Variants (submissions):VCV003481908(1)",
  );
  expect(source?.getAttribute("x")).toBe("0");
});

it("matches clicked submissions by variant, category and accession within their indexed locus", async () => {
  const request = serveClinVar();
  const input = await clinVarModule.fetch(context(2));
  if (input.kind !== "interpretations") throw new Error("Expected interpretation rows");
  const record = input.records.find((row) => row.subIds.length === 2);
  if (!record) throw new Error("Expected two submissions at one locus");
  const { base, config } = tracks[2];
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "full" }, config },
    data: { ...input, records: [{ ...record, subIds: record.subIds.slice(0, 1) }] },
    region,
    assembly: hg38,
  });
  const circle = view.content.querySelector("circle");
  if (!circle) throw new Error("Interpretation circle was not drawn");
  expect(circle.getAttribute("r")).toBe("6");
  expect(request.mock.calls.some(([url]) => requestUrl(url).endsWith("/clinvarSub.bb"))).toBe(
    false,
  );
  await view.click(circle);
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(record.subIds[0]),
  );
  expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain(record.subIds[1]);
  const isHeaderRequest = ([url, init]: Parameters<typeof fetch>) =>
    requestUrl(url).endsWith("/clinvarSub.bb") &&
    new Headers(init?.headers).get("Range")?.startsWith("bytes=0-");
  expect(request.mock.calls.filter(isHeaderRequest)).toHaveLength(1);
  const close = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (button) => button.textContent === "Close",
  );
  if (!close) throw new Error("Submission details have no close button");
  await act(async () => close.click());
  request.mockClear();
  await view.click(circle);
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(record.subIds[0]),
  );
  expect(request.mock.calls.some(([url]) => requestUrl(url).endsWith("/clinvarSub.bb"))).toBe(true);
  expect(request.mock.calls.filter(isHeaderRequest)).toHaveLength(0);
});

it("shows selected details in the host's container, which keeps them while the track reloads", async () => {
  serveClinVar();
  const input = await clinVarModule.fetch(context(2));
  if (input.kind !== "interpretations") throw new Error("Expected interpretation rows");
  const record = input.records.find((row) => row.subIds.length === 2);
  if (!record) throw new Error("Expected two submissions at one locus");
  const { base, config } = tracks[2];
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn();
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "full" }, config },
    data: { ...input, records: [{ ...record, subIds: record.subIds.slice(0, 1) }] },
    region,
    assembly: hg38,
    featureDetails: { onOpen, containers: new Map([[base.id, details]]) },
  });
  expect(details.textContent).toBe("Select a feature in this track to see its details.");
  const circle = view.content.querySelector("circle");
  if (!circle) throw new Error("Interpretation circle was not drawn");
  await view.click(circle);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(base.id);
  await vi.waitFor(() => expect(details.textContent).toContain(record.subIds[0]));
  expect(details.querySelector("h2")?.textContent).toBe(record.changes || record.name);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  // A zoom shows the loading state in place of the renderer, which then mounts again.
  const renders = view.content;
  await view.setView({ region: { ...region, start: region.start - 500, end: region.end + 500 } });
  expect(view.content).not.toBe(renders);
  expect(details.textContent).toContain(record.subIds[0]);
  // A new source drops the details, as it closes the window.
  await view.update({ config: { url: `${config.url}?moved` } });
  expect(details.textContent).toBe(
    "The track's source changed. Select a feature in this track to see its details.",
  );
  // Restoring the old source does not bring the old selection back.
  await view.update({ config: { url: config.url } });
  expect(details.textContent).toBe(
    "The track's source changed. Select a feature in this track to see its details.",
  );
});

it("distinguishes indexed bins containing one and fifty covered bases at the same depth", async () => {
  const { base, config } = tracks[0];
  const region = { chromosome: "chr17", start: 0, end: 200 };
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "dense" }, config },
    assembly: hg38,
    region,
    width: 2,
    data: {
      kind: "coverage",
      reason: "window",
      summaries: [1, 50].map((count, index) => ({
        chromosome: region.chromosome,
        start: index * 100,
        end: (index + 1) * 100,
        kind: "summary" as const,
        validCount: count,
        min: 1,
        max: 1,
        sum: count,
        sumSquares: count,
        mean: 1,
      })),
    },
  });
  const graph = view.content.querySelector("path[data-coverage-max]");
  expect(graph?.getAttribute("data-coverage-max")).toBe("0.5");
  expect(graph?.getAttribute("d")).toBe("M0,64v-1h1v1ZM1,64v-46h1v46Z");
});

it.each(modes)("keeps the empty-state message legible in %s", async (display) => {
  const { base, config } = tracks[0];
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display }, config: { ...config, rowHeight: 8 } },
    data: { kind: "variants", records: [] },
    assembly: hg38,
    region,
  });
  expect(view.container.textContent).toContain("No ClinVar annotations in view");
  expect(view.height).toBeGreaterThanOrEqual(14);
});

it("matches any listed molecular consequence and treats blank as missing", async () => {
  serveClinVar();
  const data = await clinVarModule.fetch(context(0));
  if (data.kind !== "variants") throw new Error("Expected ClinVar variants");
  const row = data.records[0];
  const rows = [
    { ...row, molConseq: "intron variant, missense variant," },
    { ...row, molConseq: " " },
  ];
  const defaults = tracks[0].config.filters;
  expect(
    filters.filterVariants(rows, "clinvarMain", { ...defaults, consequence: ["missense variant"] }),
  ).toEqual([rows[0]]);
  expect(filters.filterVariants(rows, "clinvarMain", { ...defaults, consequence: [""] })).toEqual([
    rows[1],
  ]);
});

it("clears selected details on a source change and preserves unknown HTML entities as text", async () => {
  serveClinVar();
  const data = await clinVarModule.fetch(context(0));
  if (data.kind !== "variants") throw new Error("Expected ClinVar variants");
  const { base, config } = tracks[0];
  const row = { ...data.records[0], origName: "example|A &amp; &constructor; &toString;" };
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "full" }, config },
    data: { ...data, records: [row] },
    assembly: hg38,
    region,
  });
  const feature = view.content.querySelector('rect[role="button"]');
  if (!feature) throw new Error("Expected a visible variant");
  await view.click(feature);
  expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(
    "A & &constructor; &toString;",
  );
  await view.update({ config: { url: "https://example.test/clinvarMain.bb" } });
  await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
  await view.update({ config: { url: config.url } });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("reuses variant filters and the overscan index when panning inside the loaded region", async () => {
  const filter = vi.spyOn(filters, "filterVariants");
  const index = vi.spyOn(viewportVariants, "indexClinVarVariants");
  serveClinVar();
  const data = await clinVarModule.fetch(context(0));
  if (data.kind !== "variants") throw new Error("Expected ClinVar variants");
  const { base, config } = tracks[0];
  const view = await mountTrack({
    module: clinVarModule,
    track: { base: { ...base, display: "pack" }, config },
    data,
    assembly: hg38,
    region,
    visibleRegion: { ...region, end: region.end - 100 },
  });
  expect(filter).toHaveBeenCalledTimes(1);
  expect(index).toHaveBeenCalledTimes(1);
  for (const offset of [20, 40, 60]) {
    await view.setView({
      visibleRegion: { ...region, start: region.start + offset, end: region.end - 100 + offset },
    });
  }
  expect(filter).toHaveBeenCalledTimes(1);
  expect(index).toHaveBeenCalledTimes(1);
  await view.update({ config: { filters: { significance: ["LB"] } } });
  expect(filter).toHaveBeenCalledTimes(2);
  expect(index).toHaveBeenCalledTimes(2);
});

it("picks nearby overscan from either side while leaving boundary insertions visible", async () => {
  serveClinVar();
  const data = await clinVarModule.fetch(context(0));
  if (data.kind !== "variants") throw new Error("Expected ClinVar variants");
  const row = data.records[0];
  const viewport = { ...region, start: 2_000, end: 2_100 };
  const left = (distance: number) => ({
    ...row,
    start: viewport.start - distance - 1,
    end: viewport.start - distance,
  });
  const right = (distance: number) => ({
    ...row,
    start: viewport.end + distance,
    end: viewport.end + distance + 1,
  });
  const start = { ...row, start: viewport.start, end: viewport.start };
  const end = { ...row, start: viewport.end, end: viewport.end };
  const records = [
    right(0),
    start,
    left(0),
    end,
    left(1),
    right(1),
    ...Array.from({ length: 1_000 }, (_, i) => left(i + 50)),
  ];
  const index = viewportVariants.indexClinVarVariants(records);
  const { visible, outside } = viewportVariants.partitionClinVarVariants(index, viewport);
  expect(visible).toEqual([start, end]);
  const nearest = viewportVariants.nearestClinVarOverscan(index, outside, viewport);
  expect(nearest).toHaveLength(1_000);
  expect(nearest.slice(0, 4)).toEqual([right(0), left(0), left(1), right(1)]);
});

it("applies independent settings without rereading the source", async () => {
  const request = serveClinVar();
  const view = await mount(2, "full");
  const dialog = await view.openSettings();
  const height = [...dialog.querySelectorAll("input")].find(
    (field) => field.labels?.[0]?.textContent === "Track height",
  );
  if (!height) throw new Error("Missing height control");
  const calls = request.mock.calls.length;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(height, "256");
    height.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    height.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  expect(view.height).toBe(256);
  expect(view.content.querySelector("circle")?.getAttribute("r")).toBe("12");
  await view.update({ config: { categories: [3], minSubmissions: 2 } });
  expect(view.content.querySelectorAll("circle")).toHaveLength(0);
  expect(request.mock.calls).toHaveLength(calls);
});
