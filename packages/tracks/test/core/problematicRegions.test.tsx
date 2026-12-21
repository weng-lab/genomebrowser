// @vitest-environment jsdom
import { hg38, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import {
  problematicRegionsModule,
  type ProblematicRegion,
  type ProblematicRegionsConfig,
} from "@weng-lab/genomebrowser-tracks/problematic-regions";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const url = "https://example.test/problematic.bb";
const base = { id: "problematic", title: "Problematic Regions" };
const region = { chromosome: "chr1", start: 0, end: 1000 };
const schema = "string chrom; uint chromStart; uint chromEnd; string name;";
const config = { url, dataset: "encBlacklist" } as const;
const lowMappability = { ...region, start: 100, end: 200, name: "Low Mappability", fields: [] };

function fetchRegions(
  dataset: ProblematicRegionsConfig["dataset"],
  end = region.end,
  assembly = hg38,
  signal?: AbortSignal,
) {
  const viewport = { ...region, end };
  return problematicRegionsModule.fetch({
    track: problematicRegionsModule.create({ base, config: { url, dataset } }),
    demand: {
      region: viewport,
      visibleRegion: viewport,
      width: 820,
      basePairDetail: false,
      assembly,
    },
    resources: createResources(),
    signal,
  });
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  ["encBlacklist", "Low Mappability"],
  ["grcExclusions", "false_duplication"],
] as const)("reads %s BED4 detail at chromosome scale by byte range", async (dataset, name) => {
  const requests = serveRanges(() =>
    singleRecordBigBed([name], { standardColumns: 4, autoSql: schema }),
  );
  await expect(fetchRegions(dataset, 248_956_422)).resolves.toMatchObject({
    kind: "items",
    items: [{ chromosome: "chr1", start: 100, end: 200, name }],
  });
  expect(requests).toHaveBeenCalled();
});

it("validates AutoSQL and assembly before interpreting records", async () => {
  serveRanges(() =>
    singleRecordBigBed(["name"], {
      standardColumns: 4,
      autoSql: schema.replace("string name", "string label"),
    }),
  );
  await expect(fetchRegions("encBlacklist")).rejects.toThrow("encBlacklist BED4 schema");
  await expect(fetchRegions("grcExclusions", region.end, { ...hg38, id: "hg19" })).rejects.toThrow(
    "requires the hg38 assembly",
  );

  const controller = new AbortController();
  controller.abort();
  await expect(
    fetchRegions("encBlacklist", region.end, hg38, controller.signal),
  ).rejects.toMatchObject({
    name: "AbortError",
  });
});

it.each([
  ["dense", 14, 0],
  ["squish", 14, 0],
  ["pack", 28, 2],
  ["full", 42, 2],
] as const)(
  "places overlapping intervals and their native labels in %s mode",
  async (display, height, labels) => {
    const items: ProblematicRegion[] = [
      lowMappability,
      { ...lowMappability, start: 150, end: 151, name: "High Signal Region" },
      { ...lowMappability, start: 500, end: 501, name: "" },
    ];
    const view = await mountTrack({
      module: problematicRegionsModule,
      track: { base: { ...base, display }, config },
      data: { kind: "items", items },
      assembly: hg38,
      region,
      width: 800,
    });
    const glyphs = [...view.content.querySelectorAll('rect[fill="#000000"]')];
    expect(glyphs.map((glyph) => [glyph.getAttribute("x"), glyph.getAttribute("width")])).toEqual([
      ["80", "80"],
      ...(display === "squish" || display === "pack"
        ? [
            ["400", "1"],
            ["120", "1"],
          ]
        : [
            ["120", "1"],
            ["400", "1"],
          ]),
    ]);
    expect(view.height).toBe(height);
    expect(view.content.querySelectorAll('text[fill="#000000"]')).toHaveLength(labels);
  },
);

it("uses the displayed location as the tooltip title for an unnamed region", async () => {
  const view = await mountTrack({
    module: problematicRegionsModule,
    track: { base, config },
    data: { kind: "items", items: [{ ...lowMappability, start: 500, end: 501, name: "" }] },
    assembly: hg38,
    region,
  });
  const mark = view.content.querySelector('[aria-label="chr1:501–501"]')!;
  const tooltip = await view.hover(mark);
  expect(tooltip.match(/chr1:501–501/g)).toHaveLength(2);
});

it("refetches on dataset changes, recolors without reading, and shows feature details", async () => {
  const requests = serveRanges(() =>
    singleRecordBigBed([lowMappability.name], { standardColumns: 4, autoSql: schema }),
  );
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn<FeatureDetailsHost["onOpen"]>();
  const fetch = vi.fn(problematicRegionsModule.fetch);
  const view = await mountTrack({
    module: { ...problematicRegionsModule, fetch },
    track: { base, config },
    assembly: hg38,
    region,
    width: 820,
    featureDetails: { onOpen, containers: new Map([[base.id, details]]) },
  });
  const mark = () => view.content.querySelector('[aria-label="Low Mappability"]')!;
  const tooltip = await view.hover(mark());
  expect(tooltip).toContain("chr1:101–200");
  expect(tooltip).toContain("100 bp");
  await view.click(mark());
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(base.id);
  expect(details.textContent).toContain("100 bp");
  expect(details.textContent).toContain("hg38");
  expect(details.querySelector('a[href="https://example.test/problematic.bb"]')).not.toBeNull();

  const reads = requests.mock.calls.length;
  await view.update({ base: { color: "#123456" } });
  expect(view.content.querySelector('rect[fill="#123456"]')).not.toBeNull();
  expect(requests).toHaveBeenCalledTimes(reads);
  const fetches = fetch.mock.calls.length;
  await view.update({ config: { dataset: "grcExclusions" } });
  expect(fetch).toHaveBeenCalledTimes(fetches + 1);
  expect(fetch.mock.lastCall?.[0].track.config.dataset).toBe("grcExclusions");
});
