// @vitest-environment jsdom
import { hg38, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import {
  gnomadModule,
  type GnomadConfig,
  type GnomadDataset,
  type GnomadDisplay,
} from "@weng-lab/genomebrowser-tracks/gnomad";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { variantLink } from "../../src/gnomad/presentation";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const url = "https://example.test/gnomad.bb";
const base = { id: "gnomad", title: "gnomAD" };
const region = { chromosome: "chr1", start: 0, end: 400 };
const exomes = "gnomadExomesVariantsV4_1";
const genomes = "gnomadGenomesVariantsV4_1";
const cnv = "gnomadCopyNumberVariants";
const lof = "pliByTranscriptV4_1_1";
const missense = "missenseByTranscriptV4_1_1";

const bedColumns = "chrom chromStart chromEnd name score strand thickStart thickEnd";
const bed12Columns = `${bedColumns} itemRgb blockCount int[blockCount]:blockSizes int[blockCount]:chromStarts`;
const variantFields = `${bedColumns} reserved ref alt FILTER AC AN AF faf95 nhomalt rsId genes annot variation_type uint:_startPos _displayName grpmax AC_grpmax AN_grpmax AF_grpmax nhomaltX nhemi bigInt:_dataOffset int:_dataLen`;
const variantColumns =
  "md5|0|.|100|101|230,159,0|G|T|PASS|0|120|0|1.234e-7|0|rs123|GENE1, GENE2, |missense|missense_variant,intron_variant|101|chr1-101-G-T|N/A|N/A|N/A|N/A|0|N/A|94753761233|1901";
const transcriptColumns = "ENST00000000001|0|-|120|182|210,191,13|2|35,30,|0,70,";
const fixture = {
  [exomes]: {
    fields: variantFields,
    columns: variantColumns,
    standardColumns: 9,
  },
  [genomes]: {
    fields: variantFields,
    columns: variantColumns.replace("|120|0|", "|120|1.21e-6|"),
    standardColumns: 9,
  },
  [cnv]: {
    fields: `${bedColumns} itemRgb svlen svtype genes sc sn sf sc_xx sn_xx sf_xx sc_xy sn_xy sf_xy`,
    columns:
      "12345__DEL|0|.|100|200|255,0,0|-100|DEL|GENE1|1|400000|2.5e-6|0|200000|0|1|200000|5e-6",
    standardColumns: 9,
  },
  [lof]: {
    fields: `${bed12Columns} _mouseOver float:_loeuf float:_pli geneName synonymous pLoF constraintFlags geneFlags qualityMetrics`,
    columns: `${transcriptColumns}|LOEUF: NA, pLI: NA|1.06|-1|GENE1|Synonymous exp: 161.5, obs: 147, Z = 0.68, o/e = 0.91 (0.80 - 1.04)|pLoF exp: NA, obs: NA, pLI = NA, o/e = NA (NA)|no_exp_lof|none|prop bp AN90: 1.0000e+00, mean AS MQ: NA`,
    standardColumns: 12,
  },
  [missense]: {
    fields: `${bed12Columns} _mouseOver float:_zscore geneName synonymous missense constraintFlags geneFlags qualityMetrics`,
    columns: `${transcriptColumns}|Z: -0.48|-0.48|GENE1||Missense exp: 276.4, obs: 295, Z = -0.48, o/e = 1.07 (0.97 - 1.18)|none|none|`,
    standardColumns: 12,
  },
};

function serve(
  dataset: GnomadDataset,
  options: {
    columns?: string;
    fields?: string;
    end?: number;
    additionalRecords?: { start: number; end: number; columns: string }[];
  } = {},
) {
  const { columns, fields, standardColumns } = fixture[dataset];
  const autoSql = (options.fields ?? fields)
    .split(" ")
    .map((field) => (field.includes(":") ? `${field.replace(":", " ")};` : `string ${field};`))
    .join("\n");
  return serveRanges(() =>
    singleRecordBigBed((options.columns ?? columns).split("|"), {
      autoSql,
      standardColumns,
      end: options.end,
      additionalRecords: options.additionalRecords?.map(({ start, end, columns }) => ({
        start,
        end,
        columns: columns.split("|"),
      })),
    }),
  );
}

function read(dataset: GnomadDataset, window = region, assembly = hg38, signal?: AbortSignal) {
  return gnomadModule.fetch({
    track: gnomadModule.create({ base, config: { url, dataset } }),
    demand: { region: window, visibleRegion: window, width: 1000, basePairDetail: false, assembly },
    resources: createResources(),
    signal,
  });
}

function mount(
  dataset: GnomadDataset,
  display: GnomadDisplay = "pack",
  featureDetails?: FeatureDetailsHost,
) {
  return mountTrack({
    module: gnomadModule,
    track: { base: { ...base, display }, config: { url, dataset } },
    region,
    assembly: hg38,
    featureDetails,
  });
}

afterEach(() => vi.unstubAllGlobals());

it.each([exomes, genomes] as const)("decodes the %s BED9+22 schema", async (dataset) => {
  serve(dataset);
  await expect(read(dataset)).resolves.toMatchObject({
    kind: "items",
    items: [
      {
        dataset,
        kind: "variant",
        name: "md5",
        AF: dataset === exomes ? 0 : 1.21e-6,
        faf95: 1.234e-7,
        AC: 0,
        grpmax: undefined,
        AF_grpmax: undefined,
        nhemi: undefined,
        genes: ["GENE1", "GENE2"],
        variation_type: ["missense_variant", "intron_variant"],
        reserved: "rgb(230,159,0)",
        _startPos: 101,
        _dataOffset: "94753761233",
        _dataLen: 1901,
      },
    ],
  });
});

it("reads signed CNV size and XX/XY site frequencies without treating missing counts as zero", async () => {
  serve(cnv, { columns: fixture[cnv].columns.replace("|0|200000|0|", "|N/A|200000|0|") });
  await expect(read(cnv)).resolves.toMatchObject({
    kind: "items",
    items: [{ kind: "cnv", svlen: -100, sf: 2.5e-6, sc_xx: undefined, sf_xx: 0, sf_xy: 5e-6 }],
  });
});

it("preserves valid negative missense Z-scores and removes the LoF placeholder", async () => {
  serve(lof);
  await expect(read(lof)).resolves.toMatchObject({
    kind: "items",
    items: [
      {
        _loeuf: undefined,
        _pli: undefined,
        geometry: {
          introns: [{ start: 135, end: 170 }],
          exonParts: [
            { kind: "utr", start: 100, end: 120 },
            { kind: "cds", start: 120, end: 135 },
            { kind: "cds", start: 170, end: 182 },
            { kind: "utr", start: 182, end: 200 },
          ],
        },
      },
    ],
  });
  serve(missense);
  await expect(read(missense)).resolves.toMatchObject({
    kind: "items",
    items: [{ _zscore: -0.48 }],
  });
});

it("rejects a file whose AutoSQL columns are out of order", async () => {
  serve(exomes, { fields: variantFields.replace("ref alt", "alt ref") });
  await expect(read(exomes)).rejects.toThrow("UCSC gnomadExomesVariantsV4_1 schema");
});

it.each([lof, missense] as const)(
  "keeps valid %s transcripts alongside malformed exon blocks",
  async (dataset) => {
    const { columns } = fixture[dataset];
    serve(dataset, {
      additionalRecords: ["0,", "0,10,", "0,95,", "0,N/A,"].map((starts, index) => ({
        start: 100,
        end: 200,
        columns: columns.replace("ENST00000000001", `bad-${index}`).replace("0,70,", starts),
      })),
    });
    await expect(read(dataset)).resolves.toMatchObject({
      kind: "items",
      items: [{ name: "ENST00000000001" }],
    });
  },
);

it("rejects unsupported assemblies through the fetch promise without a source request", async () => {
  const request = serve(cnv);
  await expect(read(cnv, region, { ...hg38, id: "mm10" })).rejects.toThrow("hg38");
  expect(request).not.toHaveBeenCalled();
});

it("links mitochondrial variants using the M contig", async () => {
  serve(genomes);
  const data = await read(genomes);
  const item = data.kind === "items" ? data.items[0] : undefined;
  if (item?.kind !== "variant") throw new Error("Expected a variant fixture.");
  const variant = { ...item, _startPos: 3243, ref: "A", alt: "G" };
  for (const chromosome of ["chrM", "chrMT"]) {
    expect(variantLink({ ...variant, chromosome })).toBe(
      "https://gnomad.broadinstitute.org/variant/M-3243-A-G?dataset=gnomad_r4",
    );
  }
});

it.each([
  [exomes, { minimumFrequency: 0 }, { minimumFrequency: 1e-5 }],
  [
    genomes,
    { annotations: ["synonymous", "missense", "pLoF"], qualityFlags: ["PASS"] },
    { qualityFlags: ["AC0"] },
  ],
  [lof, { pli: { min: 0, max: 1 } }, { pli: { min: 1, max: 1 } }],
  [missense, { zScore: { min: -20, max: 11 } }, { zScore: { min: -1, max: 2 } }],
] satisfies [GnomadDataset, Partial<GnomadConfig>, Partial<GnomadConfig>][])(
  "shows unfiltered density for the default %s settings and prompts for custom filters",
  async (dataset, defaults, custom) => {
    const view = await mountTrack({
      module: gnomadModule,
      track: { base, config: { url, dataset, ...defaults } },
      data: {
        kind: "summary",
        bins: [
          {
            kind: "summary",
            chromosome: "chr1",
            start: 100,
            end: 200,
            validCount: 100,
            min: 1,
            max: 1,
            sum: 100,
            sumSquares: 100,
            mean: 1,
          },
        ],
      },
      region,
      assembly: hg38,
    });
    expect(view.container.textContent).toContain("gnomAD density (unfiltered)");
    expect(view.content.querySelector("rect")).not.toBeNull();
    await view.update({ config: custom });
    expect(view.container.textContent).toContain("Zoom in to apply gnomAD filters");
    expect(view.content.querySelector("rect")).toBeNull();
    await view.update({ config: defaults });
    expect(view.container.textContent).toContain("gnomAD density (unfiltered)");
  },
);

it("uses bounded indexed reads and stops cancelled reads", async () => {
  serve(exomes);
  await expect(read(exomes, { ...region, end: 10_000_000 })).resolves.toEqual({ kind: "zoom-in" });
  await expect(read(exomes, region, hg38, AbortSignal.abort())).rejects.toHaveProperty(
    "name",
    "AbortError",
  );
});

it.each(["dense", "squish", "pack", "full"] as const)(
  "draws transcript exon geometry in %s",
  async (display) => {
    // Leave enough room for the second transcript and its label on the first row in Pack.
    serve(lof, {
      additionalRecords: [
        {
          start: 280,
          end: 380,
          columns: fixture[lof].columns
            .replace("ENST00000000001", "ENST00000000002")
            .replace("|120|182|", "|300|362|"),
        },
      ],
    });
    const view = await mount(lof, display);
    expect(view.content.querySelectorAll('[data-gene-part="utr"]')).toHaveLength(4);
    expect(view.content.querySelectorAll('[data-gene-part="cds"]')).toHaveLength(4);
    expect(view.content.querySelector("[data-intron-direction-mark]")).not.toBeNull();
    expect(view.content.textContent?.includes("ENST00000000001")).toBe(
      display === "pack" || display === "full",
    );
    await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
      `./__snapshots__/gnomad.${display}.svg`,
    );
  },
);

it("renders zero-length insertions, native colors and links using the original position", async () => {
  serve(exomes, {
    end: 100,
    columns: fixture[exomes].columns.replace("|G|T|", "|G|TGC|").replace("101-G-T|", "101-G-TGC|"),
  });
  const details = document.createElement("div");
  document.body.append(details);
  onTestFinished(() => details.remove());
  const onOpen = vi.fn<FeatureDetailsHost["onOpen"]>();
  const view = await mount(exomes, "pack", { onOpen, containers: new Map([[base.id, details]]) });
  const mark = view.content.querySelector('[aria-label="chr1-101-G-TGC"]')!;
  expect(mark.querySelector('path[stroke="rgb(230,159,0)"]')).not.toBeNull();
  expect(await view.hover(mark)).toContain("Insertion");
  await view.click(mark);
  expect(onOpen).toHaveBeenCalledWith(base.id);
  expect(details.textContent).toContain("1.2340e-7");
  expect(details.querySelector('a[href$="1-101-G-TGC?dataset=gnomad_r4"]')).not.toBeNull();
  expect(details.querySelector('a[href$="/snp/rs123"]')).not.toBeNull();
});

it("relabels and filters without fetching again", async () => {
  const request = serve(exomes);
  const view = await mount(exomes);
  const fetched = request.mock.calls.length;
  await view.update({ config: { variantLabels: ["displayName", "rsId"] } });
  expect(view.content.textContent).toContain("rs123/chr1-101-G-T");
  await view.update({ config: { minimumFrequency: 1e-6 } });
  expect(view.container.textContent).toContain("match the filters");
  await view.update({
    config: { minimumFrequency: 0, consequences: ["intron_variant"], annotations: ["missense"] },
  });
  expect(view.content.querySelector('[aria-label="chr1-101-G-T"]')).not.toBeNull();
  await view.update({ config: { qualityFlags: ["AC0"] } });
  expect(view.content.querySelector('[aria-label="chr1-101-G-T"]')).toBeNull();
  expect(request).toHaveBeenCalledTimes(fetched);
});

it("deduplicates the display-name rsID fallback and removes empty labels", async () => {
  serve(exomes, { columns: variantColumns.replace("chr1-101-G-T", "NA") });
  const view = await mount(exomes);
  await view.update({ config: { variantLabels: ["displayName", "rsId"] } });
  expect([...view.content.querySelectorAll("text")].map(({ textContent }) => textContent)).toEqual([
    "rs123",
  ]);
  await view.update({ config: { variantLabels: [] } });
  expect(view.content.querySelectorAll("text")).toHaveLength(0);
  expect(view.content.querySelector('[aria-label="rs123"]')).not.toBeNull();
});

it("draws native CNV intervals and filters by structural type", async () => {
  serve(cnv);
  const view = await mount(cnv);
  const mark = view.content.querySelector('[aria-label="12345__DEL"]')!;
  expect(mark.querySelector('rect[fill="rgb(255,0,0)"]')?.getAttribute("width")).toBe("250");
  await view.update({ config: { siteFrequency: { min: 1e-5 } } });
  expect(view.content.querySelector('[aria-label="12345__DEL"]')).toBeNull();
  await view.update({ config: { siteFrequency: undefined, sampleCount: { min: 1, max: 1 } } });
  expect(view.content.querySelector('[aria-label="12345__DEL"]')).not.toBeNull();
  await view.update({ config: { cnvType: "DUP" } });
  expect(view.content.querySelector('[aria-label="12345__DEL"]')).toBeNull();
});

it.each([
  [lof, { pli: { min: 0 } }],
  [lof, { loeuf: { max: 2 } }],
  [missense, { zScore: { min: 0 } }],
] as const)("filters missing or out-of-range constraint values on %s", async (dataset, config) => {
  serve(dataset);
  const view = await mount(dataset);
  expect(view.content.querySelector('[aria-label="ENST00000000001"]')).not.toBeNull();
  await view.update({ config: config satisfies Partial<GnomadConfig> });
  expect(view.content.querySelector('[aria-label="ENST00000000001"]')).toBeNull();
});
