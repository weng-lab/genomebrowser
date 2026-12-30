// @vitest-environment jsdom
import { hg38, mm10, type FeatureDetailsHost } from "@weng-lab/genomebrowser";
import { hgncModule, type HgncDisplay } from "@weng-lab/genomebrowser-tracks/hgnc";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { hgncLocusTypes } from "../../src/hgnc/schema";
import * as coverage from "../../src/shared/coverage";
import { exportTrackSvg } from "../exportTrackSvg";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const url = "https://example.test/hgnc.bb";
const base = { id: "hgnc", title: "HGNC" };
const config = { url };
const region = { chromosome: "chr1", start: 0, end: 600 };
const fields =
  "name score strand thickStart thickEnd reserved symbol geneName locus_group locus_type status location location_sortable alias_symbol alias_name prev_symbol prev_name gene_group gene_group_id date_approved_reserved date_symbol_changed date_name_changed date_modified entrez_id ensembl_gene_id vega_id ucsc_id ena refseq_accession ccds_id uniprot_ids pubmed_id mgd_id rgd_id lsdb cosmic omim_id mirbase homeodb snornabase bioparadigms_slc orphanet pseudogeneOrg horde_id merops imgt iuphar kznf_gene_catalog mamitTrnadb cd lncrnadb enzyme_id intermediate_filament_db rna_central_ids lncipedia gtrnadb agr mane_select gencc".split(
    " ",
  );
const values: Record<string, string> = {
  name: "HGNC:1000",
  score: "0",
  strand: "-",
  thickStart: "100",
  thickEnd: "200",
  reserved: "13,20,118",
  symbol: "GENE1",
  geneName: "Example gene",
  locus_group: "protein-coding gene",
  locus_type: "gene with protein product",
  status: "Approved",
  alias_symbol: "A1|A2",
  alias_name: "Other, long name|Another name",
  prev_symbol: "OLD1",
  ensembl_gene_id: "ENSG00000000001",
  refseq_accession: "NM_000001.1|invalid-accession|NR_100000",
  uniprot_ids: "P01234",
  entrez_id: "123",
};

function serve(fieldNames = fields) {
  const autoSql = ["chrom", "chromStart", "chromEnd", ...fieldNames]
    .map((name) => `string ${name};`)
    .join("\n");
  return serveRanges(() =>
    singleRecordBigBed(
      fields.map((name) => values[name] ?? ""),
      {
        autoSql,
        standardColumns: 9,
      },
    ),
  );
}

function fetchRegion(assembly = hg38, renderRegion = region) {
  return hgncModule.fetch({
    track: hgncModule.create({ base, config }),
    demand: {
      region: renderRegion,
      visibleRegion: renderRegion,
      width: 820,
      basePairDetail: false,
      assembly,
    },
    resources: createResources(),
  });
}

async function mount(display: HgncDisplay, featureDetails?: FeatureDetailsHost) {
  serve();
  const data = await fetchRegion();
  if (data.kind !== "items") throw new Error("Expected HGNC features.");
  const [item] = data.items;
  const overlapping = {
    ...item,
    name: "HGNC:1001",
    symbol: "GENE2",
    start: 150,
    end: 300,
    strand: "+",
    reserved: "rgb(9,99,11)",
    locus_type: "long non-coding RNA",
    locus_group: "non-coding RNA",
  };
  return mountTrack({
    module: hgncModule,
    track: { base: { ...base, display }, config },
    data: {
      kind: "items",
      items: [
        item,
        overlapping,
        {
          ...item,
          name: "HGNC:1002",
          symbol: "GENE3",
          start: 420,
          end: 520,
          thickStart: 420,
          thickEnd: 520,
        },
      ],
    },
    region,
    assembly: hg38,
    featureDetails,
    width: 820,
  });
}

afterEach(() => vi.unstubAllGlobals());

it("validates the hg38 BED9+53 AutoSQL and decodes nomenclature and coordinates", async () => {
  serve();
  await expect(fetchRegion()).resolves.toMatchObject({
    kind: "items",
    items: [
      {
        chromosome: "chr1",
        start: 100,
        end: 200,
        name: "HGNC:1000",
        symbol: "GENE1",
        locus_type: "gene with protein product",
        alias_symbol: "A1|A2",
        reserved: "rgb(13,20,118)",
      },
    ],
  });
  serve(fields.map((name) => (name === "geneName" ? "gene_name" : name)));
  await expect(fetchRegion()).rejects.toThrow("UCSC HGNC BED9+53");
});

it("rejects unsupported assemblies without requesting the file", async () => {
  const request = serve();
  await expect(fetchRegion(mm10)).rejects.toThrow("requires the hg38 assembly");
  expect(request).not.toHaveBeenCalled();
});

it("bounds detail reads on wide regions", async () => {
  serve();
  await expect(fetchRegion(hg38, { ...region, end: 6_000_000 })).resolves.toEqual({
    kind: "zoom-in",
  });
});

it.each(["dense", "squish", "pack", "full"] as const)("renders HGNC in %s", async (display) => {
  const view = await mount(display);
  expect(view.content.querySelectorAll('rect[fill="rgb(13,20,118)"]')).toHaveLength(2);
  expect(view.content.querySelectorAll('[role="button"]')).toHaveLength(3);
  expect(view.height).toBe({ dense: 14, squish: 14, pack: 28, full: 42 }[display]);
  expect(view.content.textContent?.includes("GENE1")).toBe(
    display === "pack" || display === "full",
  );
  await expect(await exportTrackSvg(view.container.querySelector("svg")!)).toMatchFileSnapshot(
    `./__snapshots__/hgnc.${display}.svg`,
  );
});

it("updates labels, filters, density and color while preserving typed records", async () => {
  const view = await mount("pack");
  await view.update({ config: { labels: ["name", "refseq_accession", "symbol"] } });
  expect(view.content.textContent).toContain(
    "GENE1/HGNC:1000/NM_000001.1/invalid-accession/NR_100000",
  );
  await view.update({ config: { locusTypes: ["long non-coding RNA"], labels: ["symbol"] } });
  expect(view.content.querySelector('[aria-label="GENE1"]')).toBeNull();
  expect(view.content.querySelector('[aria-label="GENE2"]')).not.toBeNull();
  await view.update({ base: { color: "#123456" }, config: { colorMode: "track" } });
  expect(view.content.querySelector('rect[fill="#123456"]')).not.toBeNull();
  await view.update({ config: { densityGraph: true } });
  expect(view.container.textContent).toContain("HGNC annotation density");
  expect(view.content.querySelector('[aria-label="GENE2"]')).toBeNull();
  await view.update({ config: { locusTypes: [] } });
  expect(view.container.textContent).toContain(
    "No HGNC annotations match the selected locus types",
  );
});

it("falls back to the gene symbol when the selected label does not fit", async () => {
  const view = await mount("pack");
  await view.update({ config: { labels: ["symbol", "uniprot_ids", "refseq_accession"] } });
  await view.setView({ visibleRegion: { ...region, start: 101, end: 195 } });
  const mark = view.content.querySelector('[aria-label="GENE1"]')!;
  const label = mark.querySelector("text")!;
  expect(label.textContent).toBe("GENE1");
  expect(label.getAttribute("text-anchor")).toBe("start");
  const labelStart = Number(label.getAttribute("x"));
  const labelEnd = labelStart + Number(label.getAttribute("textLength"));
  const arrows = mark.querySelector("path")!.getAttribute("d")!;
  const arrowXs = [...arrows.matchAll(/[ML] ([^ ]+) /g)].map((match) => Number(match[1]));
  expect(arrowXs.length).toBeGreaterThan(0);
  expect(arrowXs.every((x) => x < labelStart || x > labelEnd)).toBe(true);

  const darkFill = label.getAttribute("fill");
  await view.update({ config: { colorMode: "track" }, base: { color: "#ffffff" } });
  expect(mark.querySelector("text")?.getAttribute("fill")).not.toBe(darkFill);
});

it("uses indexed density when every locus type is supplied and changes the zoom hint with the graph setting", async () => {
  const view = await mountTrack({
    module: hgncModule,
    track: { base, config: { ...config, locusTypes: [...hgncLocusTypes] } },
    data: {
      kind: "summary",
      bins: [
        {
          kind: "summary",
          chromosome: "chr1",
          start: 0,
          end: 100,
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
  expect(view.container.textContent).toContain("HGNC annotation density · zoom in for details");
  const settings = await view.openSettings();
  const selectAll = [...settings.querySelectorAll("button")].find(
    (button) => button.textContent === "Select all locus types",
  );
  expect(selectAll?.disabled).toBe(true);
  await view.update({ config: { densityGraph: true } });
  expect(view.container.textContent).toContain("HGNC annotation density");
  expect(view.container.textContent).not.toContain("zoom in for details");
  await view.update({ config: { locusTypes: ["long non-coding RNA"] } });
  expect(view.container.textContent).toContain(
    "Zoom in to see HGNC annotations for the selected locus types",
  );
});

it("reuses density bins during a pan within the fetched region", async () => {
  const calculate = vi.spyOn(coverage, "coverageRuns");
  onTestFinished(() => calculate.mockRestore());
  const view = await mount("pack");
  await view.update({ config: { densityGraph: true } });
  expect(view.container.textContent).toContain("HGNC annotation density");
  expect(calculate).toHaveBeenCalled();

  await view.setView({ visibleRegion: { ...region, start: 10, end: 550 } });
  calculate.mockClear();
  await view.setView({ visibleRegion: { ...region, start: 20, end: 560 } });
  expect(calculate).not.toHaveBeenCalled();

  await view.update({ config: { locusTypes: ["long non-coding RNA"] } });
  expect(calculate).toHaveBeenCalledTimes(1);
});

it("shows the feature details tab with validated external links", async () => {
  const panel = document.createElement("div");
  document.body.append(panel);
  onTestFinished(() => panel.remove());
  const onOpen = vi.fn<FeatureDetailsHost["onOpen"]>();
  const view = await mount("pack", { onOpen, containers: new Map([["hgnc", panel]]) });
  const gene = view.content.querySelector('[aria-label="GENE1"]')!;
  expect(await view.hover(gene)).toContain("A1, A2");
  await view.click(gene);
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("hgnc");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(panel.querySelector("h2")?.textContent).toBe("GENE1");
  expect(panel.textContent).toContain("Alternative nomenclature");
  expect(panel.querySelector('a[href$="/HGNC:1000"]')?.textContent).toBe("HGNC:1000");
  expect(panel.querySelector('a[href$="/nuccore/NM_000001.1"]')?.getAttribute("target")).toBe(
    "_blank",
  );
  expect(panel.querySelector('a[href$="/nuccore/NR_100000"]')).not.toBeNull();
  expect(panel.querySelector('a[href*="invalid-accession"]')).toBeNull();
  expect(panel.querySelector('a[href$="/uniprotkb/P01234/entry"]')).not.toBeNull();
});
