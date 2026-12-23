// @vitest-environment jsdom
import { hg38, mm10, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import {
  ucscAnnotationModule,
  type UcscAnnotationDataset,
  type UcscAnnotationDisplay,
} from "@weng-lab/genomebrowser-tracks/ucsc-annotations";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack, type MountedTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const region = { chromosome: "chr1", start: 0, end: 600 };
const fixtures = {
  simpleRepeat: {
    bed: 4,
    names: "name period copyNum consensusSize perMatch perIndel score A C G T entropy sequence",
    columns: ["trf", "6", "77.2", "6", "95", "3", "789", "33", "51", "0", "15", "1.43", "TAACCC"],
    parsed: { dataset: "simpleRepeat", sequence: "TAACCC", period: 6, copyNum: 77.2 },
  },
  gap: {
    bed: 3,
    names: "ix n size type bridge",
    columns: ["5", "N", "100", "scaffold", "yes"],
    parsed: { dataset: "gap", type: "scaffold", size: 100, bridge: "yes" },
  },
  phastConsElements100way: {
    bed: 5,
    names: "name score",
    columns: ["lod=313", "562"],
    parsed: { dataset: "phastConsElements100way", name: "lod=313", score: 562 },
  },
  genomicSuperDups: {
    bed: 6,
    names:
      "name score strand otherChrom otherStart otherEnd otherSize uid posBasesHit testResult verdict chits ccov alignfile alignL indelN indelS alignB matchB mismatchB transitionsB transversionsB fracMatch fracMatchIndel jcK k2K",
    columns: [
      "chr15:101906152",
      "0",
      "-",
      "chr15",
      "101906152",
      "101981189",
      "75037",
      "11764",
      "1000",
      "N/A",
      "N/A",
      "N/A",
      "N/A",
      "align_both",
      "77880",
      "71",
      "3611",
      "74269",
      "73743",
      "526",
      "331",
      "195",
      "0.992918",
      "0.991969",
      "0.00711601",
      "0.00711937",
    ],
    parsed: { dataset: "genomicSuperDups", otherChrom: "chr15", strand: "-", fracMatch: 0.992918 },
  },
};

function serve(
  dataset: UcscAnnotationDataset,
  {
    mismatched = false,
    values,
    start,
    end,
  }: { mismatched?: boolean; values?: string[]; start?: number; end?: number } = {},
) {
  const { bed, columns, names } = fixtures[dataset];
  const fieldNames = `chrom chromStart chromEnd ${mismatched ? names.replace(/^\w+/, "different") : names}`;
  const autoSql = fieldNames
    .split(" ")
    .map((name) => `string ${name};`)
    .join("\n");
  serveRanges(() =>
    singleRecordBigBed(values ?? columns, { autoSql, standardColumns: bed, start, end }),
  );
}

function trackInput(dataset: UcscAnnotationDataset, display: UcscAnnotationDisplay = "dense") {
  return {
    base: { id: dataset, title: dataset, display },
    config: { dataset, url: "https://example.test/annotations.bb" },
  };
}

function fetchData(dataset: UcscAnnotationDataset, renderRegion = region, assembly = hg38) {
  return ucscAnnotationModule.fetch({
    track: ucscAnnotationModule.create(trackInput(dataset)),
    demand: {
      region: renderRegion,
      visibleRegion: renderRegion,
      width: 800,
      basePairDetail: false,
      assembly,
    },
    resources: createResources(),
  });
}

function mount(
  dataset: UcscAnnotationDataset,
  display: UcscAnnotationDisplay,
  featureDetails?: FeatureDetailsHost,
) {
  serve(dataset);
  return mountTrack({
    module: ucscAnnotationModule,
    track: trackInput(dataset, display),
    region,
    assembly: hg38,
    featureDetails,
  });
}

afterEach(() => vi.unstubAllGlobals());

it.each(["simpleRepeat", "gap", "genomicSuperDups", "phastConsElements100way"] as const)(
  "decodes typed %s fields and rejects a mismatched AutoSQL layout",
  async (dataset) => {
    serve(dataset);
    await expect(fetchData(dataset)).resolves.toMatchObject({
      kind: "items",
      items: [{ chromosome: "chr1", start: 100, end: 200, ...fixtures[dataset].parsed }],
    });

    serve(dataset, { mismatched: true });
    await expect(fetchData(dataset)).rejects.toThrow(/BigBed with BED/);
  },
);

it("skips detail reads above 5 Mb even when a BigBed contains few records", async () => {
  serve("gap");

  await expect(fetchData("gap", { ...region, end: 5_000_000 })).resolves.toMatchObject({
    kind: "items",
    items: [{ dataset: "gap" }],
  });
  await expect(fetchData("gap", { ...region, end: 5_000_001 })).resolves.toEqual({
    kind: "zoom-in",
  });
});

it.each([
  ["gap", "dense"],
  ["simpleRepeat", "squish"],
  ["simpleRepeat", "pack"],
  ["genomicSuperDups", "full"],
] as const)("renders %s in %s mode", async (dataset, display) => {
  const { container } = await mount(dataset, display);
  const svg = await exportTrackSvg(container.querySelector("svg")!);
  await expect(svg).toMatchFileSnapshot(
    `./__snapshots__/ucscAnnotations.${dataset}.${display}.svg`,
  );
});

it.each(["pack", "full"] as const)(
  "labels only visible annotations at readable heights in %s",
  async (display) => {
    const view = await mount("gap", display);
    expect(view.content.querySelector("text")?.textContent).toBe("scaffold");

    await view.setView({ visibleRegion: { ...region, start: 201, end: 400 } });
    expect(view.content.querySelector("text")).toBeNull();
    expect(view.content.querySelector('rect[fill="transparent"]')).toBeNull();

    await view.setView({ visibleRegion: region });
    await view.update({ config: { rowHeight: 4 } });
    expect(view.content.querySelector("text")).toBeNull();
    expect(view.content.querySelector('[aria-label="scaffold"]')).not.toBeNull();
  },
);

it("opens the selected annotation in the host's details panel", async () => {
  const panel = document.createElement("div");
  document.body.append(panel);
  onTestFinished(() => panel.remove());
  const onOpen = vi.fn<FeatureDetailsHost["onOpen"]>();
  const view = await mount("gap", "pack", { onOpen, containers: new Map([["gap", panel]]) });

  await view.click(view.content.querySelector('[aria-label="scaffold"]')!);

  expect(onOpen).toHaveBeenCalledExactlyOnceWith("gap");
  expect(panel.querySelector("h2")?.textContent).toBe("scaffold");
  expect(panel.textContent).toContain("chr1:101-200");
  expect(panel.textContent).toContain("AGP component");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
});

it("opens the annotation dialog when embedded without a feature details host", async () => {
  const view = await mount("gap", "pack");
  await view.click(view.content.querySelector('[aria-label="scaffold"]')!);

  expect(document.querySelector('[role="dialog"]')?.textContent).toContain("AGP component");
});

function settingsField(dialog: Element, label: string) {
  return [...dialog.querySelectorAll("input")].find((field) =>
    [...(field.labels ?? [])].some((element) => element.textContent === label),
  )!;
}

async function enterNumber(view: MountedTrack, input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await view.settle(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await view.settle(() =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
}

it("reports an out-of-range row limit and saves the maximum valid value", async () => {
  const view = await mount("gap", "pack");
  const settings = await view.openSettings();
  const input = settingsField(settings, "Maximum rows");

  await enterNumber(view, input, "500");
  expect(settings.textContent).toContain("Enter an integer from 1 to 250.");
  expect(view.trackStore.getState().getTrack("gap")?.config).toMatchObject({ maxRows: 100 });

  await enterNumber(view, input, "250");
  expect(settings.textContent).not.toContain("Enter an integer from 1 to 250.");
  expect(view.trackStore.getState().getTrack("gap")?.config).toMatchObject({ maxRows: 250 });
});

const conserved = "phastConsElements100way";
const chr1Example = { chromosome: "chr1", start: 11_999, end: 12_700 };

it("preserves the official chr1 BED5 record and guards the assembly and score", async () => {
  serve(conserved, { start: 12_622, end: 12_663 });
  await expect(fetchData(conserved, chr1Example)).resolves.toMatchObject({
    kind: "items",
    items: [{ start: 12_622, end: 12_663, name: "lod=313", score: 562 }],
  });
  await expect(fetchData(conserved, chr1Example, mm10)).rejects.toThrow(
    "requires the hg38 assembly",
  );
  await expect(fetchData(conserved, { ...region, end: 6_000_000 })).resolves.toEqual({
    kind: "zoom-in",
  });

  for (const values of [["lod=313"], ["lod=313", "1001"], ["lod=313", ""]]) {
    serve(conserved, { values });
    await expect(fetchData(conserved)).rejects.toThrow();
  }
  serve(conserved);
  const assembly = { ...hg38, chromosomes: { chr2: hg38.chromosomes.chr2 } };
  await expect(fetchData(conserved, region, assembly)).rejects.toThrow(
    "Invalid genomic coordinates",
  );

  serve(conserved, { start: 100, end: 100 });
  await expect(fetchData(conserved)).rejects.toThrow("Invalid genomic coordinates");
});

it("uses independent BED score, label, and color settings for conserved elements", async () => {
  const view = await mount(conserved, "pack");
  const label = () => view.content.querySelector("text")?.textContent;
  expect(label()).toBe("lod=313");
  await view.update({ config: { showLabels: false, shadeByScore: true } });
  expect(label()).toBeUndefined();
  expect(view.content.querySelector('rect[fill="rgb(114, 114, 114)"]')).not.toBeNull();
  await view.update({
    base: { color: "#6e0a28" },
    config: { shadeByScore: false, showLabels: true },
  });
  expect(view.content.querySelector('rect[fill="#6e0a28"]')).not.toBeNull();
  expect(label()).toBe("lod=313");
  await view.update({ config: { minimumScore: 563 } });
  expect(view.content.querySelector('[aria-label="lod=313"]')).toBeNull();
  expect(view.container.textContent).toContain(
    "No conserved elements in view meet the minimum BED score",
  );
  await view.setView({ visibleRegion: { ...region, start: 300 } });
  expect(view.container.textContent).toContain("No annotations in view");
  await view.setView({ visibleRegion: region });
  await view.update({ config: { minimumScore: 562 } });
  expect(label()).toBe("lod=313");
});

it("restores conserved element settings and discards accepted and invalid drafts", async () => {
  const view = await mount(conserved, "pack");
  const dialog = await view.openSettings();
  const field = (label: string) => settingsField(dialog, label);
  const score = () => field("Minimum BED score");
  const getTrack = () => view.trackStore.getState().getTrack(conserved);
  const restore = () =>
    view.click(
      [...dialog.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Restore display defaults",
      )!,
    );

  await enterNumber(view, score(), "563");
  expect(getTrack()?.config).toMatchObject({ minimumScore: 563 });
  await restore();
  expect(getTrack()?.base.display).toBe("dense");
  expect(score().value).toBe("0");

  await enterNumber(view, score(), "563");
  expect(getTrack()?.config).toMatchObject({ minimumScore: 563 });
  await enterNumber(view, score(), "1001");
  await enterNumber(view, field("Maximum rows"), "251");
  expect(dialog.textContent).toContain("Enter an integer from 0 to 1000.");
  expect(dialog.textContent).toContain("Enter an integer from 1 to 250.");

  await restore();
  expect(getTrack()?.config).toMatchObject({ minimumScore: 0, maxRows: 100 });
  expect(score().value).toBe("0");
  expect(field("Maximum rows").value).toBe("100");
  expect(dialog.textContent).not.toContain("Enter an integer from");
});

it("shows separate scores and links in conserved element details", async () => {
  serve(conserved, { start: 12_622, end: 12_663 });
  const view = await mountTrack({
    module: ucscAnnotationModule,
    track: trackInput(conserved, "pack"),
    region: chr1Example,
    assembly: hg38,
  });
  await view.click(view.content.querySelector('[aria-label="lod=313"]')!);
  const details = document.querySelector('[role="dialog"]')!;
  for (const text of [
    "lod=313",
    "chr1:12,623-12,663",
    "41 bp",
    "313",
    "562 / 1000",
    "hg38",
    "100-way vertebrate alignment",
  ]) {
    expect(details.textContent).toContain(text);
  }
  expect(details.querySelectorAll("a")).toHaveLength(2);
});

it("retains a malformed LOD label and reports the log-odds score as unavailable", async () => {
  serve(conserved, { values: ["other annotation", "562"] });
  const view = await mountTrack({
    module: ucscAnnotationModule,
    track: trackInput(conserved, "pack"),
    region,
    assembly: hg38,
  });
  await view.click(view.content.querySelector('[aria-label="other annotation"]')!);
  const details = document.querySelector('[role="dialog"]')!;
  expect(details.textContent).toContain("Log-odds scoreUnavailable");
  expect(details.textContent).toContain("562 / 1000");
});
