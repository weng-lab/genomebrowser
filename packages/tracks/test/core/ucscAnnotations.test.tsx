// @vitest-environment jsdom
import { hg38 } from "@weng-lab/genomebrowser";
import {
  ucscAnnotationModule,
  type UcscAnnotationDataset,
  type UcscAnnotationDisplay,
} from "@weng-lab/genomebrowser-tracks/ucsc-annotations";
import { afterEach, expect, it, vi } from "vitest";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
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

function serve(dataset: UcscAnnotationDataset, { mismatched = false } = {}) {
  const { bed, columns, names } = fixtures[dataset];
  const fieldNames = `chrom chromStart chromEnd ${mismatched ? names.replace(/^\w+/, "different") : names}`;
  const autoSql = fieldNames
    .split(" ")
    .map((name) => `string ${name};`)
    .join("\n");
  serveRanges(() => singleRecordBigBed(columns, { autoSql, standardColumns: bed }));
}

function trackInput(dataset: UcscAnnotationDataset, display: UcscAnnotationDisplay = "dense") {
  return {
    base: { id: dataset, title: dataset, display },
    config: { dataset, url: "https://example.test/annotations.bb" },
  };
}

function fetchData(dataset: UcscAnnotationDataset) {
  return ucscAnnotationModule.fetch({
    track: ucscAnnotationModule.create(trackInput(dataset)),
    demand: { region, visibleRegion: region, width: 800, basePairDetail: false, assembly: hg38 },
    resources: createResources(),
  });
}

function mount(dataset: UcscAnnotationDataset, display: UcscAnnotationDisplay) {
  serve(dataset);
  return mountTrack({
    module: ucscAnnotationModule,
    track: trackInput(dataset, display),
    region,
    assembly: hg38,
  });
}

afterEach(() => vi.unstubAllGlobals());

it.each(["simpleRepeat", "gap", "genomicSuperDups"] as const)(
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
