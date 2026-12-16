// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeUrl } from "node:url";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTrackStore, hg38 } from "@weng-lab/genomebrowser";
import type { TrackFetchContext, TrackResources } from "@weng-lab/genomebrowser";
import { bed3Schema, BigBedReadLimitError } from "@weng-lab/genomic-reader";
import { createDbSnpTrackSet, dbSnpModule } from "@weng-lab/genomebrowser-tracks/dbsnp";
import type { DbSnpConfig } from "@weng-lab/genomebrowser-tracks/dbsnp";
import { getCachedBigBedFile } from "../../src/shared/cachedFiles";
import { densityReduction } from "../../src/dbsnp/fetch";
import { layoutVariants, variantGlyphs } from "../../src/dbsnp/layout";
import { consequence, frequency, variantLabel, variantPasses } from "../../src/dbsnp/presentation";
import { bigDbSnpSchema, hasValidArrayCounts } from "../../src/dbsnp/schema";
import type { DbSnpVariant } from "../../src/dbsnp/schema";
import { mountTrack } from "../mountTrack";

const apoe = { chromosome: "chr19", start: 44_908_499, end: 44_909_500 };
const hbb = { chromosome: "chr11", start: 5_225_399, end: 5_225_800 };
const cftr = { chromosome: "chr7", start: 117_559_399, end: 117_559_800 };
const broad = { chromosome: "chr19", start: 0, end: 58_617_616 };
const highDensity = { chromosome: "chr19", start: 44_799_999, end: 45_000_000 };
const { tracks, trackSets } = createDbSnpTrackSet();
const config = tracks[0].config;

const variantPayload = {
  name: "rs429358",
  ref: "T",
  altCount: "1",
  alts: "C,",
  shiftBases: "0",
  freqSourceCount: "31",
  minorAlleleFreq: `0.150559,-inf,0.155314,0,${"-inf,".repeat(27)}`,
  majorAllele: `T,,T,T,${",".repeat(27)}`,
  minorAllele: `C,,C,C,${",".repeat(27)}`,
  maxFuncImpact: "1583",
  class: "snv",
  ucscNotes: "clinvar,clinvarPathogenic,",
  _dataOffset: "140295522951",
  _dataLen: "5168",
};

function variant(overrides: Partial<DbSnpVariant> = {}): DbSnpVariant {
  return {
    ...apoe,
    start: 44_908_683,
    end: 44_908_684,
    ...bigDbSnpSchema.parse(variantPayload),
    fields: [],
    ...overrides,
  };
}

function context(region = apoe, index = 0, signal?: AbortSignal): TrackFetchContext<DbSnpConfig> {
  return {
    track: tracks[index],
    demand: { region, visibleRegion: region, width: 1000, basePairDetail: false, assembly: hg38 },
    resources: new Map<string, unknown>() as TrackResources,
    signal,
  };
}

const bins = [
  {
    ...apoe,
    kind: "summary" as const,
    validCount: 300,
    min: 1,
    max: 3,
    sum: 600,
    sumSquares: 1400,
    mean: 2,
  },
];

function controlledFile(request: TrackFetchContext<DbSnpConfig>) {
  const fields = ["chrom", "chromStart", "chromEnd", ...Object.keys(bigDbSnpSchema.shape)];
  const autoSql = fields
    .map((name) => {
      const type =
        {
          minorAlleleFreq: "double[freqSourceCount]",
          class: "enum(snv,mnv,ins,del,delins,identity)",
          _dataOffset: "bigint",
        }[name] ?? "string";
      return `${type} ${name};`;
    })
    .join("\n");
  const file = getCachedBigBedFile(request.resources, request.track.config.url, bed3Schema);
  vi.spyOn(file, "getMetadata").mockResolvedValue({
    autoSql,
    definedFieldCount: 4,
    fieldCount: 17,
    zoomLevels: [10, 40, 640, 163_840, 655_360],
  });
  return {
    read: vi.spyOn(file, "read").mockImplementation(async (region, { signal } = {}) => {
      signal?.throwIfAborted();
      return [
        {
          chromosome: region.chromosome,
          start: region.start + 1,
          end: region.start + 2,
          fields: Object.values(variantPayload),
        },
      ];
    }),
    readZoom: vi.spyOn(file, "readZoomLevel").mockResolvedValue(bins),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("reads real UCSC source records through the typed BigBed reader with only HTTP ranges", async () => {
  const files = new Map(
    tracks.map(({ config }) => [
      config.url,
      readFileSync(new NodeUrl(`../fixtures/dbsnp/${config.dataset}.bb`, import.meta.url)),
    ]),
  );
  const requests = new Set<string>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      requests.add(url);
      const bytes = files.get(url);
      const range = /^bytes=(\d+)-(\d+)$/.exec(new Headers(init.headers).get("Range") ?? "");
      if (!bytes || !range) {
        throw new Error("Expected a byte range for a dbSNP fixture.");
      }
      const start = Number(range[1]);
      const end = Math.min(Number(range[2]), bytes.length - 1);
      return new Response(Uint8Array.from(bytes.subarray(start, end + 1)), {
        status: 206,
        headers: { "Content-Range": `bytes ${start}-${end}/${bytes.length}` },
      });
    }),
  );
  for (const index of [0, 1]) {
    const data = await dbSnpModule.fetch(context(apoe, index));
    expect(data).toMatchObject({
      kind: "variants",
      malformed: 0,
      items: [
        {
          name: "rs429358",
          start: 44_908_683,
          end: 44_908_684,
          maxFuncImpact: 1583,
          freqSourceCount: 31,
        },
        { name: "rs7412", start: 44_908_821, end: 44_908_822 },
      ],
    });
  }
  expect(await dbSnpModule.fetch(context(hbb))).toMatchObject({
    kind: "variants",
    items: expect.arrayContaining([
      expect.objectContaining({
        name: "rs1554917535",
        class: "ins",
        start: 5_225_653,
        end: 5_225_653,
      }),
    ]),
  });
  expect(await dbSnpModule.fetch(context(cftr))).toMatchObject({
    kind: "variants",
    items: expect.arrayContaining([expect.objectContaining({ name: "rs34855237", altCount: 2 })]),
  });
  expect([...requests]).toEqual(tracks.map(({ config }) => config.url));
});

it("decodes missing and zero frequencies separately, keeps allele order and preserves exact offsets", () => {
  const item = variant();
  expect(hasValidArrayCounts(item)).toBe(true);
  expect(item._dataOffset).toBe(140_295_522_951n);
  expect(frequency(item, "1000Genomes")).toEqual({ maf: 0.150559, major: "T", minor: "C" });
  expect(frequency(item, "dbGaP_PopFreq")).toBeUndefined();
  expect(frequency(item, "TOPMED")?.maf).toBe(0.155314);
  expect(frequency(item, "KOREAN")?.maf).toBe(0);
  expect(hasValidArrayCounts({ ...item, altCount: 3 })).toBe(false);
  expect(bigDbSnpSchema.shape.minorAlleleFreq.safeParse("invalid,").success).toBe(false);
  expect(bigDbSnpSchema.shape.alts.parse("C,,G,")).toEqual(["C", "", "G"]);
  expect(consequence(123_456)).toEqual({ label: "SO:0123456", color: "#000000" });
});

it("uses the selected source and combines variant filters and label parts", () => {
  const item = variant({ altCount: 2, alts: ["C", "A"] });
  const filtered = {
    ...config,
    minMaf: 0.153,
    frequencySource: "TOPMED" as const,
    labels: ["rs", "refAlt", "majorMinor", "maf", "consequence"] as const,
  };
  expect(
    variantPasses(item, {
      ...filtered,
      labels: [...filtered.labels],
      classes: ["snv"],
      consequences: [1583],
      properties: ["multiallelic"],
    }),
  ).toBe(true);
  expect(variantPasses(item, { ...config, minMaf: 0.153, frequencySource: "1000Genomes" })).toBe(
    false,
  );
  expect(variantPasses(item, { ...config, minMaf: 0.001, frequencySource: "dbGaP_PopFreq" })).toBe(
    false,
  );
  expect(variantPasses(item, { ...config, frequencySource: "dbGaP_PopFreq" })).toBe(true);
  expect(variantPasses(item, { ...config, classes: ["del"] })).toBe(false);
  expect(variantPasses(item, { ...config, consequences: [1819] })).toBe(false);
  expect(variantLabel(item, { ...filtered, labels: [...filtered.labels] })).toBe(
    "rs429358 T/C/A T/C 0.155314 Missense variant",
  );
});

it("uses the insertion boundary and UCSC-style spans for ambiguous deletions and linked MNVs", () => {
  const item = variant({
    start: cftr.start + 10,
    end: cftr.start + 10,
    class: "ins",
    ref: "",
    alts: ["AT"],
  });
  const x = (position: number) => (position - cftr.start) * 3;
  expect(variantGlyphs(item, x)).toMatchObject([{ start: 30, end: 31, height: 1 }]);
  expect(
    variantGlyphs(
      { ...item, end: item.start + 3, ref: "AAA", alts: ["AA"], class: "del", shiftBases: 2 },
      x,
    ),
  ).toMatchObject([
    { start: 30, end: 36, height: 0.5 },
    { start: 36, end: 39, height: 1 },
  ]);
  expect(
    variantGlyphs({ ...item, end: item.start + 3, ref: "AAA", alts: ["TAT"], class: "mnv" }, x),
  ).toMatchObject([
    { start: 30, end: 39, height: 0 },
    { start: 30, end: 33, height: 1 },
    { start: 36, end: 39, height: 1 },
  ]);
});

it("draws dense overlaps by UCSC color priority, reserves label space, and counts visible full rows", () => {
  const red = variant();
  const green = variant({ maxFuncImpact: 1819, name: "rs2" });
  const blue = variant({ maxFuncImpact: 1623, name: "rs3" });
  const dense = layoutVariants([red, green, blue], config, "dense", apoe, apoe, 1000, 10);
  expect(dense.rows[0].map(({ item, label }) => [item.name, label])).toEqual([
    ["rs3", undefined],
    ["rs2", undefined],
    ["rs429358", undefined],
  ]);
  const near = variant({ start: red.start + 15, end: red.end + 15, name: "rs6" });
  expect(layoutVariants([red, near], config, "pack", apoe, apoe, 1000, 10).visibleRowCount).toBe(2);
  const squish = layoutVariants([red, near], config, "squish", apoe, apoe, 1000, 10);
  expect(squish.visibleRowCount).toBe(1);
  expect(squish.rows[0].every(({ label }) => label === undefined)).toBe(true);
  const visible = { ...apoe, start: red.start, end: red.end };
  const full = layoutVariants(
    [red, green, near],
    { ...config, maxRows: 1 },
    "full",
    apoe,
    visible,
    1000,
    10,
  );
  expect(full).toMatchObject({ visibleRowCount: 1, omitted: 1 });
});

it("packs right-side labels with their glyphs when left-side labels do not fit", () => {
  const viewport = { ...apoe, end: apoe.start + 100 };
  const left = variant({ start: viewport.start + 1, end: viewport.start + 2 });
  const near = variant({ name: "rs123456", start: viewport.start + 5, end: viewport.start + 6 });
  const packed = layoutVariants(
    [left, near],
    { ...config, labels: ["rs"] },
    "pack",
    viewport,
    viewport,
    1000,
    10,
  );
  expect(packed.visibleRowCount).toBe(2);
  expect(packed.rows[0][0]).toMatchObject({
    item: left,
    label: { text: left.name, anchor: "start", x: 24, width: 52 },
    bounds: { start: 10, end: 76 },
  });
});

it("keeps insertions on both viewport edges visible and excludes adjacent intervals", () => {
  const region = { ...apoe, start: apoe.start - 10, end: apoe.end + 10 };
  const items = [
    variant({ name: "left insertion", start: apoe.start, end: apoe.start }),
    variant({ name: "right insertion", start: apoe.end, end: apoe.end }),
    variant({ name: "left interval", start: apoe.start - 1, end: apoe.start }),
    variant({ name: "right interval", start: apoe.end, end: apoe.end + 1 }),
    variant({ name: "other chromosome", chromosome: "chr1", start: apoe.start, end: apoe.start }),
  ];
  const full = layoutVariants(items, config, "full", region, apoe, 1000, 10);
  expect(full.visibleRowCount).toBe(2);
  expect(full.rows.map(([feature]) => [feature.item.name, feature.visible])).toEqual([
    ["left insertion", true],
    ["right insertion", true],
    ["left interval", false],
    ["right interval", false],
  ]);
});

it("keeps the track set's child settings independent across restoration", () => {
  const store = createTrackStore({ modules: [dbSnpModule], tracks, trackSets });
  expect(
    store.getState().updateTrack("dbSnp155Common", {
      config: { minMaf: 0.2, frequencySource: "TOPMED", labels: ["rs", "maf"] },
    }),
  ).toEqual({ ok: true });
  const { tracks: saved, trackSets: sets } = store.getState();
  const restored = createTrackStore({
    modules: [dbSnpModule],
    ...JSON.parse(JSON.stringify({ tracks: saved, trackSets: sets })),
  });
  expect(restored.getState().getTrack("dbSnp155Common")?.config).toMatchObject({
    minMaf: 0.2,
    frequencySource: "TOPMED",
    labels: ["rs", "maf"],
  });
  expect(restored.getState().getTrack("dbSnp155")?.config).toMatchObject({
    minMaf: 0,
    frequencySource: "1000Genomes",
  });
  expect(restored.getState().trackSets[0].trackIds).toEqual(["dbSnp155", "dbSnp155Common"]);
});

it.each([apoe, hbb, cftr])("queries narrow windows with record and byte bounds", async (region) => {
  const request = context(region);
  const { read, readZoom } = controlledFile(request);
  await expect(dbSnpModule.fetch(request)).resolves.toMatchObject({
    kind: "variants",
    malformed: 0,
    items: [{ chromosome: region.chromosome }],
  });
  expect(read).toHaveBeenCalledWith(
    region,
    expect.objectContaining({
      maxRecords: 4000,
      maxDataBytes: 4_194_304,
      includeBoundaryInsertions: true,
    }),
  );
  expect(readZoom).not.toHaveBeenCalled();
});

it.each([broad, highDensity])(
  "reads indexed summaries without touching the primary data index",
  async (region) => {
    const request = context(region, 1);
    const { read, readZoom } = controlledFile(request);
    await expect(dbSnpModule.fetch(request)).resolves.toEqual({ kind: "density", bins });
    expect(read).not.toHaveBeenCalled();
    expect(readZoom).toHaveBeenCalledWith(region, expect.any(Number), expect.any(Object));
    expect(densityReduction([1, 10, 100], 100_000, 20)).toBeUndefined();
  },
);

it("uses a smaller default detail window for All dbSNP and respects explicit limits", async () => {
  const region = { ...apoe, end: apoe.start + 20_000 };
  const all = context(region);
  const common = context(region, 1);
  const allFile = controlledFile(all);
  const commonFile = controlledFile(common);

  await expect(dbSnpModule.fetch(all)).resolves.toMatchObject({ kind: "density" });
  expect(allFile.read).not.toHaveBeenCalled();
  await expect(dbSnpModule.fetch(common)).resolves.toMatchObject({ kind: "variants" });
  expect(commonFile.readZoom).not.toHaveBeenCalled();
  await expect(
    dbSnpModule.fetch({
      ...all,
      track: { ...all.track, config: { ...all.track.config, detailSpan: 40_000 } },
    }),
  ).resolves.toMatchObject({ kind: "variants" });
});

it("keeps valid variants when neighboring records have malformed or incompatible fields", async () => {
  const request = context();
  const { read } = controlledFile(request);
  read.mockResolvedValueOnce(
    [
      variantPayload,
      { ...variantPayload, class: "unexpected" },
      { ...variantPayload, minorAlleleFreq: "0.51," },
      {
        ...variantPayload,
        freqSourceCount: "1",
        minorAlleleFreq: "0.1,",
        majorAllele: "T,",
        minorAllele: "C,",
      },
      {
        ...variantPayload,
        name: "rs7412",
        freqSourceCount: "0",
        minorAlleleFreq: "",
        majorAllele: "",
        minorAllele: "",
      },
    ].map((payload, index) => ({
      chromosome: apoe.chromosome,
      start: apoe.start + index + 1,
      end: apoe.start + index + 2,
      fields: Object.values(payload),
    })),
  );
  expect(await dbSnpModule.fetch(request)).toMatchObject({
    kind: "variants",
    malformed: 3,
    items: [
      { name: "rs429358", freqSourceCount: 31 },
      { name: "rs7412", freqSourceCount: 0 },
    ],
  });
});

it("automatically scales sparse summaries and ignores invalid bins", async () => {
  const track = tracks[1];
  const valid = { ...bins[0], sum: (apoe.end - apoe.start) / 4 };
  const view = await mountTrack({
    module: dbSnpModule,
    track: { base: { ...track.base, display: "pack" }, config: track.config },
    assembly: hg38,
    region: apoe,
    data: {
      kind: "density",
      bins: [
        valid,
        { ...valid, end: valid.start },
        { ...valid, validCount: 0, sum: 999_999 },
        { ...valid, sum: -1, max: -1 },
        { ...valid, sum: Infinity, max: Number.NaN },
      ],
    },
  });
  expect(view.container.textContent).toContain("scale 0–0.25");
  const bars = view.content.querySelectorAll('[role="img"] rect');
  expect(bars).toHaveLength(1);
  expect(bars[0].getAttribute("height")).toBe("28");

  await view.update({ config: { graphAggregation: "max" } });
  expect(view.container.textContent).toContain("Peak mapping depth · scale 0–3");
  expect(view.content.querySelectorAll('[role="img"] rect')).toHaveLength(1);
});

it("edits graph height independently of variant row height", async () => {
  const track = tracks[1];
  const view = await mountTrack({
    module: dbSnpModule,
    track: { base: { ...track.base, display: "pack" }, config: track.config },
    assembly: hg38,
    region: broad,
    data: { kind: "density", bins },
  });
  const settings = await view.openSettings();
  const labels = [...settings.querySelectorAll("label")];
  const labelText = (label: HTMLLabelElement) => label.textContent?.replace(/\s*\*$/, "").trim();
  expect(labels.map(labelText)).not.toContain("Height");

  async function setDimension(name: string, value: string) {
    const label = labels.find((candidate) => labelText(candidate) === name);
    const input = document.getElementById(label?.htmlFor ?? "");
    if (!(input instanceof HTMLInputElement)) {
      throw new Error(`Expected the ${name} field`);
    }
    await view.settle(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await view.settle(() =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
  }

  await setDimension("Graph height", "80");
  expect(view.height).toBe(80);
  expect(view.trackStore.getState().getTrack(track.base.id)?.config).toMatchObject({
    graphHeight: 80,
    rowHeight: 16,
  });
  await setDimension("Row height", "24");
  expect(view.height).toBe(80);
  await view.setView({
    region: apoe,
    data: { kind: "variants", malformed: 0, items: [variant()] },
  });
  expect(view.height).toBe(24);
  await view.update({ base: { display: "squish" } });
  expect(view.height).toBe(12);
});

it("falls back on the read limit and forwards aborts without a fallback", async () => {
  const controller = new AbortController();
  const request = context(apoe, 0, controller.signal);
  const { read, readZoom } = controlledFile(request);
  read.mockRejectedValueOnce(new BigBedReadLimitError("records"));
  await expect(dbSnpModule.fetch(request)).resolves.toMatchObject({ kind: "density" });
  readZoom.mockClear();
  controller.abort();
  await expect(dbSnpModule.fetch(request)).rejects.toThrow("aborted");
  expect(readZoom).not.toHaveBeenCalled();
});

it("resets child settings and stops querying a hidden track", async () => {
  const { base, config: common } = tracks[1];
  const read = vi.fn<typeof dbSnpModule.fetch>(async () => ({ kind: "density", bins }));
  const view = await mountTrack({
    module: { ...dbSnpModule, fetch: read },
    track: {
      base: { ...base, display: "full" },
      config: { ...common, detailSpan: 12_000, minMaf: 0.3, frequencySource: "TOPMED" },
    },
    region: apoe,
    assembly: hg38,
  });
  const settings = await view.openSettings();
  const reset = [...settings.querySelectorAll("button")].find(
    ({ textContent }) => textContent === "Reset dbSNP settings",
  );
  expect(reset).toBeDefined();
  await view.click(reset!);
  expect(view.trackStore.getState().getTrack(base.id)).toMatchObject({
    base: { display: "pack" },
    config: { detailSpan: undefined, minMaf: 0, frequencySource: "1000Genomes" },
  });
  await view.settle(() => {
    view.trackStore.getState().setTrackVisibility(base.id, false);
  });
  read.mockClear();
  await view.setView({ region: broad });
  expect(read).not.toHaveBeenCalled();
  await view.settle(() => {
    view.trackStore.getState().setTrackVisibility(base.id, true);
  });
  expect(read).toHaveBeenCalledTimes(1);
});

it("closes variant details when the BigBed source changes", async () => {
  const track = tracks[1];
  const view = await mountTrack({
    module: {
      ...dbSnpModule,
      // Keep the renderer mounted with the previous data while changing the URL prop.
      configSchema: dbSnpModule.configSchema.extend({ url: z.url() }),
    },
    track: { base: { ...track.base, display: "pack" }, config: track.config },
    region: apoe,
    assembly: hg38,
    data: { kind: "variants", items: [variant()], malformed: 0 },
  });
  const feature = view.content.querySelector('[role="button"][aria-label="rs429358"]');
  if (!feature) {
    throw new Error("Expected a visible dbSNP variant");
  }

  await view.click(feature);
  expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("rs429358");
  await view.update({ config: { frequencySource: "TOPMED" } });
  expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe("rs429358");

  await view.update({ config: { url: tracks[0].config.url } });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await view.update({ config: { url: track.config.url } });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("offers accessible details and distinguishes broad density from filtered results", async () => {
  const track = tracks[1];
  const { container, setView, trackStore } = await mountTrack({
    module: dbSnpModule,
    track: { base: { ...track.base, display: "pack" }, config: track.config },
    region: apoe,
    assembly: hg38,
    data: { kind: "variants", items: [variant()], malformed: 0 },
  });
  const feature = container.querySelector('[role="button"][aria-label="rs429358"]');
  expect(feature?.querySelector('rect[fill="#ff0000"]')).not.toBeNull();
  await act(async () =>
    feature?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.textContent).toContain("1000Genomes");
  expect(dialog?.querySelector('a[href$="/snp/rs429358"]')).not.toBeNull();
  const close = Array.from(dialog?.querySelectorAll("button") ?? []).find(
    (button) => button.textContent === "Close",
  );
  await act(async () => close?.click());
  await setView({ region: broad, data: { kind: "density", bins } });
  expect(container.querySelector('[aria-label="Mean dbSNP mapping depth"]')).not.toBeNull();
  await act(async () => {
    trackStore.getState().updateTrack(track.base.id, { config: { minMaf: 0.1 } });
  });
  expect(container.querySelector('[aria-label="Mean dbSNP mapping depth"]')).toBeNull();
  expect(container.textContent).toContain("Zoom in to see filtered dbSNP variants");
});
