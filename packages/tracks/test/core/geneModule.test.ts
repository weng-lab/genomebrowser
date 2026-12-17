import { afterEach, describe, expect, it, vi } from "vitest";
import { checkGeneFiles, geneModule } from "@weng-lab/genomebrowser-tracks/gene";
import { transcriptFile } from "../fixtures/gene";
import { serveRanges } from "../fixtures/rangeHost";
import { createResources } from "../trackResources";

const base = { id: "genes", title: "Genes" };
const url = "https://example.org/genes.bb";
const region = { chromosome: "chr1", start: 90, end: 210 };

const maneAutoSql =
  "chrom chromStart chromEnd name score strand thickStart thickEnd reserved blockCount blockSizes chromStarts name2 cdsStartStat cdsEndStat exonFrames type geneName geneName2 geneType ensemblProtAcc ncbiId ncbiGene ncbiProtAcc maneStat"
    .split(" ")
    .map((field) => `string ${field};`)
    .join("\n");

function maneFile(
  status: "MANE Select" | "MANE Plus Clinical",
  refSeqId: string,
  autoSql = maneAutoSql,
) {
  return transcriptFile(
    {},
    ["ENSP000001", refSeqId, "GeneID:4595", "NP_001121897.1", status],
    200,
    autoSql,
  );
}

async function readTranscript(file: Uint8Array) {
  serveRanges(() => file);
  const [transcript] = await geneModule.fetch({
    track: geneModule.create({ base, config: { url } }),
    demand: {
      region,
      visibleRegion: region,
      width: 100,
      basePairDetail: true,
      assembly: { id: "test", chromosomes: { chr1: 1000 } },
    },
    resources: createResources(),
  });
  return transcript;
}

afterEach(() => vi.unstubAllGlobals());

describe("Gene module", () => {
  it("normalizes BigGenePredPlusV1 metadata while retaining the source record", async () => {
    const transcript = await readTranscript(transcriptFile());

    expect(transcript).toMatchObject({
      kind: "transcript",
      chromosome: "chr1",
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

  it("accepts standard BigGenePred records without tag metadata", async () => {
    const transcript = await readTranscript(transcriptFile({}, []));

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

  it.each([
    ["MANE Select", "NM_001048174.2"],
    ["MANE Plus Clinical", "NM_001128425.2"],
  ] as const)("checks and reads %s with its paired transcript IDs", async (status, ncbiId) => {
    const transcript = await readTranscript(maneFile(status, ncbiId));

    await expect(checkGeneFiles({ url })).resolves.toEqual({ url });
    expect(transcript).toMatchObject({
      transcriptId: "ENST000001",
      transcriptName: "TP53",
      tags: [status],
      attributes: { ncbiId, maneStat: status },
    });
  });

  it("rejects another 25-column file with different extension fields", async () => {
    const file = maneFile(
      "MANE Plus Clinical",
      "NM_001128425.2",
      maneAutoSql.replace("ncbiId", "otherId"),
    );

    await expect(readTranscript(file)).rejects.toThrow(/MANE BigGenePred schema/);
    await expect(checkGeneFiles({ url })).rejects.toMatchObject({ code: "UNREADABLE" });
  });

  it("maps transcription-ordered negative-strand frames onto genomic-order exons", async () => {
    const transcript = await readTranscript(transcriptFile({ strand: "-", exonFrames: "2,0," }));

    expect(transcript.exons).toEqual([
      { start: 100, end: 120, frame: 0 },
      { start: 150, end: 200, frame: 2 },
    ]);
  });

  it("normalizes display names and tag whitespace without changing the source fields", async () => {
    const transcript = await readTranscript(
      transcriptFile({ name2: "  ", geneName2: " TP53 " }, [
        " MANE_Select, basic,MANE_Select ",
        '{"support":["1","2"]}',
      ]),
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

  it.each([
    [
      "non-string attributes",
      transcriptFile({}, ["", '{"level":2}']),
      /attribute values must be strings or string arrays/,
    ],
    [
      "incomplete expanded metadata",
      transcriptFile({}, ["MANE_Select"]),
      /standard fields or the tags and attributes extension/,
    ],
    ["an invalid item RGB", transcriptFile({ reserved: "256,0,0" }), /R,G,B/],
    ["mismatched block arrays", transcriptFile({ blockCount: "3" }), /blockCount must match/],
    [
      "blocks outside the transcript",
      transcriptFile({ blockSizes: "20,60," }),
      /inside the transcript interval/,
    ],
    [
      "an invalid transcript interval",
      transcriptFile({}, [], 100),
      /end must be greater than start/,
    ],
    [
      "an invalid coding interval",
      transcriptFile({ thickStart: "99" }),
      /thickStart must be inside/,
    ],
  ] as const)("rejects %s", async (_name, file, message) => {
    await expect(readTranscript(file)).rejects.toThrow(message);
  });

  it("normalizes configured tag colors and keeps the first duplicate", () => {
    const track = geneModule.create({
      base,
      config: {
        url,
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
        base,
        config: { url, tagColors: [tagColor] },
      }),
    ).toThrow("gene input is invalid: config.tagColors");
  });
});
