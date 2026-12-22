// @vitest-environment jsdom
import { bigWigModule, type SignalSource } from "@weng-lab/genomebrowser-tracks/bigwig";
import type { BigWigValueRecord } from "@weng-lab/genomic-reader";
import { hg38 } from "@weng-lab/genomebrowser";
import { afterEach, expect, it, vi } from "vitest";
import { exportTrackSvg } from "../exportTrackSvg";
import { readerFixture, requestUrl, serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const base = { id: "signal", title: "BigWig signal", height: 50 };
const region = { chromosome: "chr1", start: 0, end: 10_496 };
const demand = { assembly: hg38, region, visibleRegion: region, width: 2, basePairDetail: false };
const blood = {
  id: "blood",
  label: "Blood",
  category: "Tissue and Primary Cell",
  color: "#fe4bad",
  url: "https://example.test/blood.bw",
  defaultSelected: true,
};
const brain = {
  id: "brain",
  label: "Brain",
  category: "Tissue and Primary Cell",
  color: "#9b9b12",
  url: "https://example.test/brain.bw",
  defaultSelected: true,
};
const liver = {
  id: "liver",
  label: "Liver",
  category: "Tissue and Primary Cell",
  color: "#a1ad32",
  url: "https://example.test/liver.bw",
  defaultSelected: false,
};
function layeredConfig([first, ...overlays]: [SignalSource, ...SignalSource[]]) {
  const { url, ...primary } = first;
  return { url, signal: { assembly: "hg38", primary, overlays } };
}
const config = layeredConfig([blood, brain, liver]);

afterEach(() => vi.unstubAllGlobals());

it("loads selected indexed signals in native order and retains cached reads when selection changes", async () => {
  const file = readerFixture("bigwig/basic.bw");
  const request = serveRanges((url) => (url === brain.url ? 503 : file));
  const signal = new AbortController().signal;
  const resources = createResources();
  const read = (selectedSources?: string[]) =>
    bigWigModule.fetch({
      track: bigWigModule.create({
        base,
        config: { ...config, signal: { ...config.signal, selectedSources } },
      }),
      demand,
      resources,
      signal,
    });
  expect(await read()).toMatchObject({
    series: [
      {
        source: { id: "blood" },
        records: expect.arrayContaining([expect.objectContaining({ kind: "summary" })]),
      },
      { source: { id: "brain" }, error: true },
    ],
  });
  expect(new Set(request.mock.calls.map(([input]) => requestUrl(input)))).toEqual(
    new Set([blood.url, brain.url]),
  );
  const initial = request.mock.calls.length;
  await expect(read([])).resolves.toEqual({ series: [] });
  await expect(read(["blood"])).resolves.toMatchObject({ series: [{ source: { id: "blood" } }] });
  expect(request).toHaveBeenCalledTimes(initial);
  await expect(read(["brain"])).rejects.toThrow("Could not read signal for Brain");
  await expect(read(["liver", "blood"])).resolves.toMatchObject({
    series: [{ source: { id: "blood" } }, { source: { id: "liver" } }],
  });
  for (const [, init] of request.mock.calls) expect(init?.signal).toBe(signal);
});

it("uses raw values when zoomed in and cancels a stale or unsupported request", async () => {
  const request = serveRanges(() => readerFixture("bigwig/basic.bw"));
  const track = bigWigModule.create({
    base,
    config: { ...config, signal: { ...config.signal, selectedSources: ["blood"] } },
  });
  const zoomed = { ...demand, region: { ...region, start: 5, end: 15 }, width: 100 };
  await expect(
    bigWigModule.fetch({ track, demand: zoomed, resources: createResources() }),
  ).resolves.toMatchObject({ series: [{ records: [{ kind: "value", value: -4.5 }] }] });
  request.mockClear();
  await expect(
    bigWigModule.fetch({
      track,
      demand,
      resources: createResources(),
      signal: AbortSignal.abort(),
    }),
  ).rejects.toHaveProperty("name", "AbortError");
  await expect(
    bigWigModule.fetch({
      track,
      demand: { ...demand, assembly: { ...hg38, id: "mm10" } },
      resources: createResources(),
    }),
  ).rejects.toThrow("requires the hg38 assembly");
  expect(request).not.toHaveBeenCalled();
});

it("draws selected organ signals on a shared scale and reports partial errors and raw values", async () => {
  // hg38 MYC locus values checked with UCSC bigWigToBedGraph.
  const start = 127_735_400;
  const region = { chromosome: "chr8", start, end: start + 2 };
  const raw = (values: number[]): BigWigValueRecord[] =>
    values.map((value, index) => ({
      kind: "value",
      chromosome: region.chromosome,
      start: start + index,
      end: start + index + 1,
      value,
    }));
  const view = await mountTrack({
    module: bigWigModule,
    track: { base, config },
    data: {
      series: [
        { source: blood, records: raw([8.789, 8.784]) },
        { source: brain, records: raw([4.183, 4.191]) },
        { source: liver, error: true },
      ],
    },
    region,
    width: 320,
    assembly: hg38,
  });
  const bloodGraph = view.content.querySelector('[data-signal-source="blood"]')!;
  const brainGraph = view.content.querySelector('[data-signal-source="brain"]')!;
  expect(bloodGraph.querySelector("path")?.getAttribute("d")).toContain("M0,50V0");
  expect(brainGraph.querySelector("path")?.getAttribute("d")).not.toContain("M0,50V0");
  expect(brainGraph.getAttribute("style")).toContain("mix-blend-mode: multiply");
  expect(view.container.textContent).toContain("Unavailable: Liver");
  const overlay = view.content.querySelector('rect[pointer-events="all"]')!;
  const tooltip = await view.move(overlay, { clientX: 0 });
  expect(tooltip).toContain("Blood · Tissue and Primary Cell");
  expect(tooltip).toContain("8.789");
  expect(tooltip).toContain("Unavailable");
});

it.each(["full", "dense"] as const)(
  "draws signed UCSC phyloP scores and keeps missing bins blank in %s",
  async (display) => {
    // Published scores at hg38 chr17:7,660,001–7,660,012, via UCSC bigWigToBedGraph.
    const start = 7_660_000;
    const region = { chromosome: "chr17", start, end: start + 12 };
    const records = [-0.05, -0.125, -2.137, -2.492, -1.844, -0.118, -0.712, 0.669].map(
      (value, index) => ({
        kind: "value" as const,
        chromosome: region.chromosome,
        start: start + index,
        end: start + index + 1,
        value,
      }),
    );
    const source = { ...blood, label: "phyloP", color: "#3c3c8c" };
    const view = await mountTrack({
      module: bigWigModule,
      track: {
        base: { ...base, display, color: source.color },
        config: {
          ...layeredConfig([source]),
          negativeColor: "#8c3c3c",
          defaultRange: { min: -0.5, max: 4 },
        },
      },
      data: { series: [{ source, records }] },
      region,
      width: 120,
      assembly: hg38,
    });
    expect(view.content.querySelector('path[fill="#3c3c8c"]')?.getAttribute("d")).toMatch(/^M70,/);
    expect(view.content.querySelector('path[fill="#8c3c3c"]')?.getAttribute("d")).toMatch(/^M0,/);
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/bigwigSignal.${display}.svg`,
    );
  },
);

it("emits one hover for a signal pixel and no data callback over an empty pixel", async () => {
  const onHover = vi.fn();
  const onLeave = vi.fn();
  const view = await mountTrack({
    module: bigWigModule,
    track: { base, config: layeredConfig([blood]) },
    interaction: { onHover, onLeave },
    data: {
      series: [
        {
          source: blood,
          records: [{ kind: "value", chromosome: "chr1", start: 0, end: 10, value: 3 }],
        },
      ],
    },
    region: { chromosome: "chr1", start: 0, end: 20 },
    width: 2,
    assembly: hg38,
  });
  const overlay = view.content.querySelector('rect[pointer-events="all"]')!;
  vi.spyOn(overlay, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 20, 50));
  expect(await view.move(overlay, { clientX: 2 })).toContain("3");
  await view.move(overlay, { clientX: 3 });
  expect(onHover).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ min: 3, max: 3 }),
    expect.anything(),
  );
  expect(await view.move(overlay, { clientX: 12 })).toContain("No data");
  await view.move(overlay, { clientX: 13 });
  expect(onHover).toHaveBeenCalledTimes(1);
  expect(onLeave).toHaveBeenCalledTimes(1);
});

it.each([
  [2, 8],
  [-8, -2],
])("draws both same-sign extrema in Points mode for %s and %s", async (min, max) => {
  const view = await mountTrack({
    module: bigWigModule,
    track: {
      base,
      config: { ...layeredConfig([blood]), windowing: "extrema", graphType: "points" },
    },
    data: {
      series: [
        {
          source: blood,
          records: [min, max].map((value, start) => ({
            kind: "value" as const,
            chromosome: "chr1",
            start,
            end: start + 1,
            value,
          })),
        },
      ],
    },
    region: { chromosome: "chr1", start: 0, end: 2 },
    width: 1,
    assembly: hg38,
  });
  const glyphs = [...view.content.querySelectorAll("[data-signal-source] path")]
    .map((path) => path.getAttribute("d") ?? "")
    .join("");
  expect(glyphs.match(/M/g)).toHaveLength(2);
});

it("scales to visible bins and shows the empty notice when only the fetched margin has data", async () => {
  const region = { chromosome: "chr1", start: 0, end: 100 };
  let recordReads = 0;
  const view = await mountTrack({
    module: bigWigModule,
    track: { base, config: layeredConfig([blood]) },
    data: {
      series: [
        {
          source: blood,
          records: [
            {
              kind: "value",
              chromosome: "chr1",
              start: 0,
              end: 10,
              get value() {
                recordReads++;
                return 9;
              },
            },
          ],
        },
      ],
    },
    region,
    visibleRegion: { ...region, start: 20, end: 80 },
    width: 240,
    assembly: hg38,
  });
  expect(view.container.textContent).toContain("No signal in this region");
  expect(view.content.querySelector('line[stroke="#b4b7bc"]')).toBeNull();
  const readsBeforePan = recordReads;
  expect(readsBeforePan).toBeGreaterThan(0);
  await view.setView({ visibleRegion: { ...region, start: 0, end: 60 } });
  expect(recordReads).toBe(readsBeforePan);
  expect(view.container.textContent).not.toContain("No signal in this region");
  expect(view.content.querySelector('line[stroke="#b4b7bc"]')).not.toBeNull();
});

it("keeps an independent bound when the automatic side would reverse the range", async () => {
  const view = await mountTrack({
    module: bigWigModule,
    track: { base, config: { ...layeredConfig([blood]), yRange: { min: 5 } } },
    data: {
      series: [
        {
          source: blood,
          records: [{ kind: "value", chromosome: "chr1", start: 0, end: 10, value: 3 }],
        },
      ],
    },
    region: { chromosome: "chr1", start: 0, end: 10 },
    width: 150,
    assembly: hg38,
  });
  const marks = [...view.content.querySelectorAll('path[stroke="#ff0000"]')].map((path) =>
    path.getAttribute("d"),
  );
  expect(marks[1]).toMatch(/M 0.5 50 l 0 -2/);
  expect(view.container.textContent).toContain("5");
  expect(view.container.textContent).toContain("8");
  await view.update({ config: { showClampIndicators: false } });
  expect(view.content.querySelector('path[stroke="#ff0000"]')).toBeNull();
});
