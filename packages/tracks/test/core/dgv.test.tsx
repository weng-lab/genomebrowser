// @vitest-environment jsdom
import { hg38, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import { dgvModule, type DgvConfig, type DgvDisplay } from "@weng-lab/genomebrowser-tracks/dgv";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const url = "https://example.test/dgv.bb";
const base = { id: "dgv", title: "DGV Structural Variation" };
const region = { chromosome: "chr1", start: 0, end: 500 };
const fixture = {
  standard: {
    columns:
      "nsv123|0|+|100|100|200,0,0|loss|Example study|26073780|Sequencing||nsv456|nssv123, nssv124|369|0|2|Example cohort|GENE1|SAMPLE1|100",
    fields:
      "chrom chromStart chromEnd name score strand thickStart thickEnd itemRgb varType reference pubMedId method platform mergedVariants supportingVariants sampleSize observedGains observedLosses cohortDescription genes samples _size",
    standardColumns: 9,
  },
  gold: {
    columns:
      "gssvG123|0|.|200|200|0,0,200|3|1,60,1|0,20,99|gssvG123|CNV|Gain|7|2|nssv1, nssv2|2|Example Study 1, Example Study 2|1|Sequencing|1|Read depth|2|ID1, ID2|2.5%|Example population 2|80",
    fields:
      "chrom chromStart chromEnd name score strand thickStart thickEnd reserved blockCount int[blockCount]:blockSizes int[blockCount]:chromStarts dgvID variant_type variant_sub_type inner_rank num_variants string[num_variants]:variants num_studies string[num_studies]:Studies num_platforms string[num_platforms]:Platforms number_of_algorithms string[number_of_algorithms]:algorithms num_samples string[num_samples]:samples Frequency PopulationSummary num_unique_samples_tested",
    standardColumns: 12,
  },
};

function serve(
  kind: keyof typeof fixture,
  { modifyFields = (fields: string) => fields, modifyColumns = (columns: string) => columns } = {},
) {
  const { columns, fields, standardColumns } = fixture[kind];
  const autoSql = modifyFields(fields)
    .split(" ")
    .map((field) => (field.includes(":") ? field.replace(":", " ") : `string ${field}`))
    .map((declaration) => `${declaration};`)
    .join("\n");
  serveRanges(() =>
    singleRecordBigBed(modifyColumns(columns).split("|"), { standardColumns, autoSql }),
  );
}

function fetchVariants(dataset: DgvConfig["dataset"], assembly = hg38) {
  return dgvModule.fetch({
    track: dgvModule.create({ base, config: { url, dataset } }),
    demand: { region, visibleRegion: region, width: 820, basePairDetail: false, assembly },
    resources: createResources(),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(["dgvMerged", "dgvSupporting"] as const)(
  "reads typed %s study and sample fields",
  async (dataset) => {
    serve("standard");
    await expect(fetchVariants(dataset)).resolves.toMatchObject({
      kind: "items",
      items: [
        {
          name: "nsv123",
          varType: "loss",
          category: "loss",
          sampleSize: 369,
          observedGains: 0,
          observedLosses: 2,
          supportingVariants: "nssv123, nssv124",
          mergedVariants: "nsv456",
        },
      ],
    });
  },
);

it("rejects a different BED12+17 schema before interpreting Gold Standard features", async () => {
  serve("gold", {
    modifyFields: (fields) => fields.replace("PopulationSummary", "alternateField"),
  });
  await expect(fetchVariants("dgvGold")).rejects.toThrow("dgvGold schema");
});

it("rejects unsupported assemblies through the fetch promise", async () => {
  const result = fetchVariants("dgvGold", { ...hg38, id: "hg19" });
  await expect(result).rejects.toThrow("requires the hg38 assembly");
});

async function goldData(modifyColumns?: (columns: string) => string) {
  serve("gold", { modifyColumns });
  const data = await fetchVariants("dgvGold");
  if (data.kind !== "items") throw new Error("Expected DGV Gold variants");
  return data;
}

async function mountGold(
  display: DgvDisplay,
  modifyColumns?: (columns: string) => string,
  featureDetails?: FeatureDetailsHost,
) {
  const data = await goldData(modifyColumns);
  return mountTrack({
    module: dgvModule,
    track: { base: { ...base, display }, config: { url, dataset: "dgvGold" } },
    data,
    assembly: hg38,
    region,
    width: 820,
    featureDetails,
  });
}

it.each(["dense", "squish", "pack", "full"] as const)(
  "draws Gold Standard blocks in %s",
  async (display) => {
    const data = await goldData();
    const second = {
      ...data.items[0],
      name: "gssvG124",
      dgvID: "gssvG124",
      start: 300,
      end: 400,
      thickStart: 400,
      thickEnd: 400,
    };
    const view = await mountTrack({
      module: dgvModule,
      track: { base: { ...base, display }, config: { url, dataset: "dgvGold" } },
      data: { ...data, items: [...data.items, second] },
      assembly: hg38,
      region,
      width: 820,
    });
    expect(view.content.querySelectorAll('rect[fill="rgb(0,0,200)"]')).toHaveLength(6);
    expect(view.content.querySelector("line")).not.toBeNull();
    expect(view.height).toBe({ dense: 14, squish: 7, pack: 14, full: 28 }[display]);
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/dgv.${display}.svg`,
    );
  },
);

it("shows type and coordinates on hover and Gold study evidence on click", async () => {
  const view = await mountGold("pack");
  const mark = view.content.querySelector('[aria-label="gssvG123, CNV · Gain"]')!;
  const tooltip = await view.hover(mark);
  expect(tooltip).toContain("chr1:101-200");
  expect(tooltip).toContain("100 bp");
  await view.click(mark);
  const dialog = document.querySelector('[role="dialog"]')?.textContent;
  expect(dialog).toContain("Example Study 1");
  expect(dialog).toContain("Example population 2");
  expect(dialog).toContain("2.5%");
  expect(dialog).toContain("nssv1, nssv2");
});

it("shows Gold study evidence in the host's details panel", async () => {
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn<FeatureDetailsHost["onOpen"]>();
  const view = await mountGold("pack", undefined, {
    onOpen,
    containers: new Map([[base.id, details]]),
  });

  await view.click(view.content.querySelector('[aria-label="gssvG123, CNV · Gain"]')!);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(base.id);
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(details.querySelector("h2")?.textContent).toBe("gssvG123");
  expect(details.textContent).toContain("Example Study 1");
  expect(details.textContent).toContain("Example population 2");
});

it("filters variants by type and uses the track color when requested", async () => {
  const view = await mountGold("pack");
  await view.update({ config: { variantFilter: "loss" } });
  expect(view.container.textContent).toContain("No DGV variants in view");
  expect(view.content.querySelector('[role="button"]')).toBeNull();
  await view.update({
    base: { color: "#123456" },
    config: { variantFilter: "gain", colorMode: "track" },
  });
  expect(view.content.querySelectorAll('rect[fill="#123456"]')).toHaveLength(3);
});

it("draws a plain interval when a Gold Standard record has an empty block list", async () => {
  const view = await mountGold("pack", (columns) => columns.replace("|3|1,60,1|0,20,99|", "|0|||"));
  expect(view.content.querySelectorAll('rect[fill="rgb(0,0,200)"]')).toHaveLength(1);
  expect(view.content.querySelector("line")).toBeNull();
});

it("renders Gold blocks that share a start and combines identical rectangles", async () => {
  const errors = vi.spyOn(console, "error");
  const view = await mountGold("pack", (columns) =>
    columns.replace("|3|1,60,1|0,20,99|", "|3|1,60,1|0,0,0|"),
  );
  expect(view.content.querySelectorAll('rect[fill="rgb(0,0,200)"]')).toHaveLength(2);
  expect(errors.mock.calls.map(([message]) => String(message))).not.toContainEqual(
    expect.stringContaining("same key"),
  );
});

it("keeps the summary scale, bars, and track height while panning across the fetched region", async () => {
  const bin = (start: number, depth: number) => ({
    kind: "summary" as const,
    chromosome: "chr1",
    start,
    end: start + 100,
    validCount: 100,
    min: depth,
    max: depth,
    sum: 100 * depth,
    sumSquares: 100 * depth ** 2,
    mean: depth,
  });
  const view = await mountTrack({
    module: dgvModule,
    track: { base: { ...base, color: "#123456" }, config: { url, dataset: "dgvSupporting" } },
    data: { kind: "summary", bins: [bin(0, 1), bin(200, 2)] },
    assembly: hg38,
    region,
    visibleRegion: { ...region, start: 0, end: 100 },
  });
  const barHeights = () =>
    [...view.content.querySelectorAll('rect[fill="#123456"]')].map((bar) =>
      bar.getAttribute("height"),
    );
  expect(barHeights()).toEqual(["12", "24"]);
  expect(view.height).toBe(40);

  await view.setView({ visibleRegion: { ...region, start: 350, end: 450 } });
  expect(barHeights()).toEqual(["12", "24"]);
  expect(view.height).toBe(40);
});
