import type { GenomicRegion, TrackFetchContext, TrackResources } from "@weng-lab/genomebrowser";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reader = vi.hoisted(() => ({ createBigBedFile: vi.fn() }));

vi.mock("@weng-lab/genomic-reader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@weng-lab/genomic-reader")>()),
  createBigBedFile: reader.createBigBedFile,
}));

import { fetchGene, parseBigGenePredRecord } from "../../src/gene/data/fetch";
import { checkGeneFiles, geneModule } from "../../src/gene";
import { bigGenePredSchema } from "../../src/gene/data/schema";
import { getObservedGeneTags } from "../../src/gene/data/tagCatalog";
import type { GeneConfig } from "../../src/gene/schema";

const rawFields = {
  name: "ENST000001",
  score: "960",
  strand: "+",
  thickStart: "110",
  thickEnd: "190",
  reserved: "255,0,0",
  blockCount: "2",
  blockSizes: "20,50,",
  chromStarts: "0,50,",
  name2: "TP53-201",
  cdsStartStat: "cmpl",
  cdsEndStat: "cmpl",
  exonFrames: "0,1,",
  type: "coding",
  geneName: "ENSG000001",
  geneName2: "TP53",
  geneType: "protein_coding",
  tags: "MANE_Select,Ensembl_canonical,MANE_Select",
  attributes: '{"havana_transcript":"OTTHUMT000001"}',
} as const;

function record(overrides: Record<string, unknown> = {}) {
  const { tags, attributes, ...standardFields } = rawFields;
  return {
    chromosome: "chr17",
    start: 100,
    end: 200,
    ...bigGenePredSchema.parse(standardFields),
    fields: [tags, attributes],
    ...overrides,
  };
}

function createResources(): TrackResources {
  const values = new Map<string, unknown>();
  return {
    get: <T>(key: string) => values.get(key) as T | undefined,
    set: (key, value) => void values.set(key, value),
    delete: (key) => void values.delete(key),
    clear: () => values.clear(),
  };
}

function context(
  url: string,
  resources: TrackResources,
  region: GenomicRegion,
): TrackFetchContext<GeneConfig> {
  return {
    track: {
      base: {
        id: "genes",
        display: "full",
      },
      type: "gene",
      config: {
        url,
        tagColors: [{ tag: "MANE_Select", color: "#000000" }],
        highlightColor: "#000000",
        rowHeight: 12,
      },
    },
    demand: {
      basePairDetail: true,
      assembly: { id: "test", chromosomes: { chr17: 1_000 } },
      region,
      visibleRegion: region,
      width: 100,
    },
    resources,
  };
}

const maneMetadata = {
  fieldCount: 25,
  definedFieldCount: 12,
  autoSql: [
    "chrom",
    "chromStart",
    "chromEnd",
    ...Object.keys(bigGenePredSchema.shape),
    "ensemblProtAcc",
    "ncbiId",
    "ncbiGene",
    "ncbiProtAcc",
    "maneStat",
  ]
    .map((name) => `string ${name};`)
    .join("\n"),
  zoomLevels: [],
};

describe("Gene module", () => {
  beforeEach(() => reader.createBigBedFile.mockReset());

  it("normalizes BigGenePredPlusV1 metadata while retaining the source record", () => {
    const transcript = parseBigGenePredRecord(record());

    expect(transcript).toMatchObject({
      kind: "transcript",
      chromosome: "chr17",
      start: 100,
      end: 200,
      transcriptId: "ENST000001",
      transcriptName: "TP53-201",
      geneId: "ENSG000001",
      geneName: "TP53",
      tags: ["MANE_Select", "Ensembl_canonical"],
      attributes: { havana_transcript: "OTTHUMT000001" },
      exons: [
        { start: 100, end: 120, frame: 0 },
        { start: 150, end: 200, frame: 1 },
      ],
      source: {
        blockCount: 2,
        blockSizes: [20, 50],
        chromStarts: [0, 50],
        exonFrames: [0, 1],
        reserved: "255,0,0",
        geneType: "protein_coding",
        tags: "MANE_Select,Ensembl_canonical,MANE_Select",
        attributes: '{"havana_transcript":"OTTHUMT000001"}',
      },
    });
  });

  it("accepts standard BigGenePred records without tag metadata", () => {
    const transcript = parseBigGenePredRecord(record({ fields: [] }));

    expect(transcript).toMatchObject({
      transcriptId: "ENST000001",
      transcriptName: "TP53-201",
      geneId: "ENSG000001",
      geneName: "TP53",
      tags: [],
      attributes: {},
      source: {
        geneType: "protein_coding",
        fields: [],
      },
    });
    expect(transcript.source).not.toHaveProperty("tags");
    expect(transcript.source).not.toHaveProperty("attributes");
  });

  it("loads UCSC MANE rows with gene labels, status tags, and paired transcript IDs", async () => {
    const fields = [
      "ENSP000001",
      "NM_001128425.2",
      "GeneID:4595",
      "NP_001121897.1",
      "MANE Plus Clinical",
    ];
    const getMetadata = vi.fn<() => Promise<typeof maneMetadata>>().mockResolvedValue(maneMetadata);
    reader.createBigBedFile.mockReturnValue({
      read: vi.fn<() => Promise<ReturnType<typeof record>[]>>().mockResolvedValue([
        record({ fields }),
        record({
          name: "ENST000002",
          fields: ["ENSP000002", "NM_001048174.2", "GeneID:4595", "NP_001041639.1", "MANE Select"],
        }),
      ]),
      getMetadata,
      getHeader: vi.fn<() => Promise<typeof maneMetadata>>().mockResolvedValue(maneMetadata),
    });
    const url = "https://example.org/mane.bb";
    const region = { chromosome: "chr17", start: 90, end: 210 };
    await expect(checkGeneFiles({ url })).resolves.toEqual({ url });
    const transcripts = await fetchGene(context(url, createResources(), region));

    expect(transcripts.map((transcript) => transcript.tags)).toEqual([
      ["MANE Plus Clinical"],
      ["MANE Select"],
    ]);
    expect(transcripts[0]).toMatchObject({
      transcriptId: "ENST000001",
      transcriptName: "TP53",
      attributes: { ncbiId: "NM_001128425.2", maneStat: "MANE Plus Clinical" },
      source: { fields },
    });
  });

  it("rejects another 25-column file with different extension fields", async () => {
    const fields = [
      "ENSP000001",
      "NM_001128425.2",
      "GeneID:4595",
      "NP_001121897.1",
      "MANE Plus Clinical",
    ];
    reader.createBigBedFile.mockReturnValue({
      read: vi
        .fn<() => Promise<ReturnType<typeof record>[]>>()
        .mockResolvedValue([record({ fields })]),
      getMetadata: vi.fn<() => Promise<typeof maneMetadata>>().mockResolvedValue({
        ...maneMetadata,
        autoSql: maneMetadata.autoSql.replace("ncbiId", "otherId"),
      }),
      getHeader: vi.fn<() => Promise<typeof maneMetadata>>().mockResolvedValue(maneMetadata),
    });
    const url = "https://example.org/other.bb";
    const region = { chromosome: "chr17", start: 90, end: 210 };
    await expect(checkGeneFiles({ url })).rejects.toMatchObject({ code: "UNREADABLE" });
    await expect(fetchGene(context(url, createResources(), region))).rejects.toThrow(
      /MANE BigGenePred schema/,
    );
  });

  it("maps transcription-ordered negative-strand frames onto genomic-order exons", () => {
    const transcript = parseBigGenePredRecord(record({ strand: "-", exonFrames: [2, 0] }));

    expect(transcript.exons).toEqual([
      { start: 100, end: 120, frame: 0 },
      { start: 150, end: 200, frame: 2 },
    ]);
  });

  it("normalizes display names and tag whitespace without changing the source fields", () => {
    const transcript = parseBigGenePredRecord(
      record({
        name2: "  ",
        geneName2: " TP53 ",
        fields: [" MANE_Select, basic,MANE_Select ", '{"support":["1","2"]}'],
      }),
    );

    expect(transcript).toMatchObject({
      transcriptName: "ENST000001",
      geneName: "TP53",
      tags: ["MANE_Select", "basic"],
      attributes: { support: ["1", "2"] },
      source: {
        name2: "  ",
        geneName2: " TP53 ",
        tags: " MANE_Select, basic,MANE_Select ",
      },
    });
  });

  it("rejects attributes that are not a string-valued JSON object", () => {
    expect(() => parseBigGenePredRecord(record({ fields: ["", '{"level":2}'] }))).toThrow(
      /attribute values must be strings or string arrays/,
    );
  });

  it("rejects incomplete expanded metadata", () => {
    expect(() => parseBigGenePredRecord(record({ fields: ["MANE_Select"] }))).toThrow(
      /standard fields or the tags and attributes extension/,
    );
  });

  it("rejects invalid item-RGB source values", () => {
    expect(() => bigGenePredSchema.parse({ ...rawFields, reserved: "256,0,0" })).toThrow(/R,G,B/);
  });

  it.each([
    ["mismatched block arrays", { blockCount: 3 }, /blockCount must match/],
    ["blocks outside the transcript", { blockSizes: [20, 60] }, /inside the transcript interval/],
    ["an invalid transcript interval", { end: 100 }, /end must be greater than start/],
    ["an invalid coding interval", { thickStart: 99 }, /thickStart must be inside/],
  ])("rejects %s", (_name, overrides, message) => {
    expect(() => parseBigGenePredRecord(record(overrides))).toThrow(message);
  });

  it("reuses the cached genomic reader for repeated file reads", async () => {
    const read = vi.fn().mockResolvedValue([record()]);
    reader.createBigBedFile.mockReturnValue({ read });
    const resources = createResources();
    const region = { chromosome: "chr17", start: 90, end: 210 };

    await fetchGene(context("https://example.org/genes.bb", resources, region));
    await fetchGene(context("https://example.org/genes.bb", resources, region));

    expect(reader.createBigBedFile).toHaveBeenCalledOnce();
    expect(reader.createBigBedFile).toHaveBeenCalledWith({
      url: "https://example.org/genes.bb",
      schema: bigGenePredSchema,
    });
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledWith(region, { signal: undefined });
  });

  it("accumulates tags observed across successful reads of the same source", async () => {
    const read = vi
      .fn()
      .mockResolvedValueOnce([record({ fields: ["MANE_Select", "{}"] })])
      .mockResolvedValueOnce([record({ fields: ["Ensembl_canonical,basic", "{}"] })]);
    reader.createBigBedFile.mockReturnValue({ read });
    const resources = createResources();
    const region = { chromosome: "chr17", start: 90, end: 210 };
    const url = "https://example.org/observed-tags.bb";

    await fetchGene(context(url, resources, region));
    await fetchGene(context(url, resources, region));

    expect(getObservedGeneTags(url)).toEqual(["basic", "Ensembl_canonical", "MANE_Select"]);
  });

  it("creates full tracks with shared row-layout and color defaults", () => {
    const track = geneModule.create({
      base: {
        id: "genes",
        title: "Genes",
      },
      config: { url: "YOUR_URL_HERE" },
    });

    expect(track).toMatchObject({
      type: "gene",
      base: { display: "full", height: 12, color: "#4b9560" },
      config: {
        url: "YOUR_URL_HERE",
        tagColors: [{ tag: "MANE_Select", color: "#000000" }],
        highlightColor: "#000000",
        rowHeight: 12,
      },
    });
  });

  it("normalizes configured tag colors and keeps the first duplicate", () => {
    const track = geneModule.create({
      base: {
        id: "genes",
        title: "Genes",
      },
      config: {
        url: "YOUR_URL_HERE",
        tagColors: [
          { tag: " Ensembl_canonical ", color: "#112233" },
          { tag: "MANE_Select", color: "#445566" },
          { tag: "Ensembl_canonical", color: "#778899" },
        ],
      },
    });

    expect(track.config.tagColors).toEqual([
      { tag: "Ensembl_canonical", color: "#112233" },
      { tag: "MANE_Select", color: "#445566" },
    ]);
  });

  it.each([
    ["an empty tag", { tag: " ", color: "#112233" }],
    ["an invalid color", { tag: "MANE_Select", color: "rebeccapurple" }],
  ])("rejects %s in tag color configuration", (_name, tagColor) => {
    expect(() =>
      geneModule.create({
        base: {
          id: "genes",
          title: "Genes",
        },
        config: { url: "YOUR_URL_HERE", tagColors: [tagColor] },
      }),
    ).toThrow();
  });
});
