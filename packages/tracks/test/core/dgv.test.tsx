// @vitest-environment jsdom
import { hg38 } from "@weng-lab/genomebrowser";
import { dgvModule, type DgvConfig, type DgvDisplay } from "@weng-lab/genomebrowser-tracks/dgv";
import { afterEach, expect, it, vi } from "vitest";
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

function serve(kind: keyof typeof fixture, modifyFields = (fields: string) => fields) {
  const { columns, fields, standardColumns } = fixture[kind];
  const autoSql = modifyFields(fields)
    .split(" ")
    .map((field) => (field.includes(":") ? field.replace(":", " ") : `string ${field}`))
    .map((declaration) => `${declaration};`)
    .join("\n");
  serveRanges(() => singleRecordBigBed(columns.split("|"), { standardColumns, autoSql }));
}

function fetchVariants(dataset: DgvConfig["dataset"]) {
  return dgvModule.fetch({
    track: dgvModule.create({ base, config: { url, dataset } }),
    demand: { region, visibleRegion: region, width: 820, basePairDetail: false, assembly: hg38 },
    resources: createResources(),
  });
}

afterEach(() => vi.unstubAllGlobals());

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
  serve("gold", (fields) => fields.replace("PopulationSummary", "alternateField"));
  await expect(fetchVariants("dgvGold")).rejects.toThrow("dgvGold schema");
});

async function mountGold(display: DgvDisplay) {
  serve("gold");
  const data = await fetchVariants("dgvGold");
  if (data.kind !== "items") throw new Error("Expected DGV Gold variants");
  expect(data.items[0]).toMatchObject({
    kind: "gold",
    blockSizes: [1, 60, 1],
    chromStarts: [0, 20, 99],
    num_variants: 2,
    num_unique_samples_tested: 80,
  });
  return mountTrack({
    module: dgvModule,
    track: { base: { ...base, display }, config: { url, dataset: "dgvGold" } },
    data,
    assembly: hg38,
    region,
    width: 820,
  });
}

it.each(["dense", "squish", "pack", "full"] as const)(
  "draws Gold Standard blocks in %s",
  async (display) => {
    const view = await mountGold(display);
    expect(view.content.querySelectorAll('rect[fill="rgb(0,0,200)"]')).toHaveLength(3);
    expect(view.content.querySelector("line")).not.toBeNull();
    expect(view.height).toBe(display === "squish" ? 7 : 14);
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/dgv.${display}.svg`,
    );
  },
);

it("shows type and coordinates on hover and Gold study evidence on click", async () => {
  const view = await mountGold("pack");
  const mark = view.content.querySelector('[aria-label="gssvG123, CNV · Gain"]')!;
  const tooltip = await view.hover(mark);
  expect(tooltip).toContain("chr1:101–200");
  expect(tooltip).toContain("100 bp");
  await view.click(mark);
  const dialog = document.querySelector('[role="dialog"]')?.textContent;
  expect(dialog).toContain("Example Study 1");
  expect(dialog).toContain("Example population 2");
  expect(dialog).toContain("2.5%");
  expect(dialog).toContain("nssv1, nssv2");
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
