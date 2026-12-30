import { expect, it } from "vitest";
import { readTracks } from "../../features/browser/trackInput";

const host = "https://data.example.test";
const row = (...cells: string[]) => cells.join("\t");

// Each case is text as a spreadsheet copies cells, tab-separated, and the requests it reads as.
// Expected values follow the table's column schema (#471).
it.each([
  {
    read: "every column a table can name, without case, as Excel copies cells",
    text: [
      row(
        "url",
        "TITLE",
        "Track Type",
        "Visibility",
        "Color",
        "height",
        "BED Columns",
        "BAI index URL",
      ),
      row(`${host}/p.bb`, "Peaks", "BigBed", "dense", "#3366CC", "24.5", "bed6", ""),
      row(`${host}/r.bam`, "Reads", "BAM", "pack", "", "", "", `${host}/r.bai`),
      "",
    ].join("\r\n"),
    tracks: [
      {
        line: 2,
        request: {
          url: `${host}/p.bb`,
          title: "Peaks",
          type: "bigbed",
          visibility: "dense",
          color: "#3366CC",
          height: 24.5,
          bedSchema: "bed6",
        },
      },
      {
        line: 3,
        request: {
          url: `${host}/r.bam`,
          title: "Reads",
          type: "bam",
          visibility: "pack",
          files: { index: `${host}/r.bai` },
        },
      },
    ],
  },
  {
    read: "named files in the URL cell, beside a main file or without one",
    text: [
      row("URL", "Track type"),
      row(`${host}/s.bw twoBit=${host}/hg38.2bit`, "dynseq"),
      row(`"cpgPlus=${host}/p.bw\ncpgminus=${host}/m.bw"`, "MethylC"),
      row(`${host}/r.bam, index=${host}/r.bai`, ""),
    ].join("\n"),
    tracks: [
      {
        line: 2,
        request: { url: `${host}/s.bw`, files: { twoBit: `${host}/hg38.2bit` }, type: "dynseq" },
      },
      {
        line: 3,
        request: { files: { cpgPlus: `${host}/p.bw`, cpgMinus: `${host}/m.bw` }, type: "methylc" },
      },
      { line: 4, request: { url: `${host}/r.bam`, files: { index: `${host}/r.bai` } } },
    ],
  },
  {
    read: "spaces inside a file's URL as part of it",
    text: [
      "URL",
      `${host}/My sample.bw`,
      `${host}/My reads.bam index=${host}/My reads.bai`,
      `"cpgPlus=${host}/c g.bw\ncpgMinus=${host}/m.bw"`,
    ].join("\n"),
    tracks: [
      { line: 2, request: { url: `${host}/My sample.bw` } },
      {
        line: 3,
        request: { url: `${host}/My reads.bam`, files: { index: `${host}/My reads.bai` } },
      },
      {
        line: 4,
        request: { files: { cpgPlus: `${host}/c g.bw`, cpgMinus: `${host}/m.bw` } },
      },
    ],
  },
  {
    read: "other columns as metadata fields, typed by their names, leaving out empty cells",
    text: [
      row("URL", "Assay", "Replicate (number)", "Treated (true/false)", "Batch (text)"),
      row(`${host}/a.bw`, "DNase-seq", "2", "TRUE", "007"),
      row(`${host}/b.bw`, "", " 1.5 ", "false", ""),
      row(`${host}/c.bw`, "", "", "", ""),
    ].join("\n"),
    tracks: [
      {
        line: 2,
        request: {
          url: `${host}/a.bw`,
          metadata: { Assay: "DNase-seq", Replicate: 2, Treated: true, Batch: "007" },
        },
      },
      { line: 3, request: { url: `${host}/b.bw`, metadata: { Replicate: 1.5, Treated: false } } },
      { line: 4, request: { url: `${host}/c.bw` } },
    ],
  },
  {
    read: "type names and IDs, R,G,B colors, and BED column counts",
    text: [
      row("URL", "Track type", "Color", "BED columns"),
      row(`${host}/g.bb`, "genes (biggenepred)", "0,128,0", ""),
      row(`${host}/c.bb`, "ccre-bigbed", "", ""),
      row(`${host}/f.bb`, "", "", "9"),
      row(`${host}/r.bb`, "cCREs", "", ""),
      row(`${host}/s.bw`, "Base scores (dynseq)", "", ""),
    ].join("\n"),
    tracks: [
      { line: 2, request: { url: `${host}/g.bb`, type: "gene", color: "#008000" } },
      { line: 3, request: { url: `${host}/c.bb`, type: "ccre-bigbed" } },
      { line: 4, request: { url: `${host}/f.bb`, bedSchema: "bed9" } },
      { line: 5, request: { url: `${host}/r.bb`, type: "ccre-bigbed" } },
      { line: 6, request: { url: `${host}/s.bw`, type: "dynseq" } },
    ],
  },
  {
    read: "methylC's colors by channel, as hex or R,G,B with or without spaces, separated by spaces, commas, or lines",
    text: [
      row("URL", "Color"),
      row(`cpgPlus=${host}/c.bw`, "CpG=#648BD8 depth=82,82,82"),
      row(`cpgPlus=${host}/c.bw`, '"chg=#ff944d,chh=255,0,255\ndepth=#525252"'),
      row(`cpgPlus=${host}/c.bw`, "cpg=255, 0, 0 chg=0, 128, 0, depth=#525252"),
    ].join("\n"),
    tracks: [
      {
        line: 2,
        request: {
          files: { cpgPlus: `${host}/c.bw` },
          colors: { cpg: "#648BD8", depth: "#525252" },
        },
      },
      {
        line: 3,
        request: {
          files: { cpgPlus: `${host}/c.bw` },
          colors: { chg: "#ff944d", chh: "#ff00ff", depth: "#525252" },
        },
      },
      {
        line: 4,
        request: {
          files: { cpgPlus: `${host}/c.bw` },
          colors: { cpg: "#ff0000", chg: "#008000", depth: "#525252" },
        },
      },
    ],
  },
  {
    read: "quoted cells holding tabs, line breaks, and quotes, numbering rows as the spreadsheet does",
    text: [
      row("URL", "Title"),
      row(`${host}/a.bw`, '"Two\nlines"'),
      row(`${host}/b.bw`, '"Tab\there, ""quoted"""'),
    ].join("\n"),
    tracks: [
      { line: 2, request: { url: `${host}/a.bw`, title: "Two\nlines" } },
      { line: 3, request: { url: `${host}/b.bw`, title: 'Tab\there, "quoted"' } },
    ],
  },
  {
    read: "one copied column, blank rows, and empty trailing columns",
    text: ["", "URL", `${host}/a.bw`, "", `${host}/b.bw`].join("\n"),
    tracks: [
      { line: 3, request: { url: `${host}/a.bw` } },
      { line: 5, request: { url: `${host}/b.bw` } },
    ],
  },
  {
    read: "a selection that ends in empty columns",
    text: [row("URL", "Title", "", ""), row(`${host}/a.bw`, "A", "", "")].join("\n"),
    tracks: [{ line: 2, request: { url: `${host}/a.bw`, title: "A" } }],
  },
])("reads $read", ({ text, tracks }) => {
  expect(readTracks(text)).toEqual({ ok: true, tracks, errors: [], unit: "Row" });
});

it("reads UCSC text with tabs as lines, not as a table", () => {
  const text = [
    row("track", "type=bigWig", `bigDataUrl=${host}/s.bw`),
    row("#", "Peaks"),
    `${host}/a.bw`,
  ].join("\n");

  expect(readTracks(text)).toEqual({
    ok: true,
    tracks: [
      { line: 1, request: { url: `${host}/s.bw`, type: "bigwig" } },
      { line: 3, request: { url: `${host}/a.bw` } },
    ],
    errors: [],
    unit: "Line",
  });
});

it("reports each row that can't become a track, and reads the others", () => {
  const text = [
    row(
      "URL",
      "Track type",
      "Visibility",
      "Color",
      "BED columns",
      "Replicate (number)",
      "Treated (true/false)",
      "BAI index URL",
    ),
    row(`${host}/good.bw`, "", "", "", "", "", "", ""),
    row("", "BigWig", "", "", "", "", "", ""),
    row("ftp://data.example.test/s.bw", "", "", "", "", "", "", ""),
    row(`${host}/s.bw`, "bigWig 6", "", "", "", "", "", ""),
    row(`${host}/s.bw`, "", "tall", "", "", "", "", ""),
    row(`${host}/s.bw`, "", "", "green", "", "", "", ""),
    row(`${host}/s.bb`, "", "", "", "bed12", "", "", ""),
    row(`${host}/s.bw`, "", "", "", "", "1,000", "", ""),
    row(`${host}/s.bw`, "", "", "", "", "", "yes", ""),
    row(`${host}/r.bam`, "", "", "", "", "", "", "data/r.bai"),
    row(`${host}/r.bam index=${host}/a.bai`, "", "", "", "", "", "", `${host}/b.bai`),
    row(`${host}/s.bw bigwig=${host}/t.bw`, "", "", "", "", "", "", ""),
    row(`${host}/s.bw ${host}/t.bw`, "", "", "", "", "", "", ""),
    row(`${host}/s.bw`, "", "", "cpg=#648bd8 red=#ff0000", "", "", "", ""),
    row(`${host}/s.bw`, "", "", "cpg=#648bd8 cpg=#000000", "", "", "", ""),
    row(`${host}/s.bw`, "", "", "depth=grey", "", "", "", ""),
    // Missing a slash, which `URL` would read.
    row("https:/data.example.test/s.bw", "", "", "", "", "", "", ""),
  ].join("\n");
  const height = readTracks(
    [row("URL", "Height"), row(`${host}/s.bw`, "0"), row(`${host}/s.bw`, "tall")].join("\n"),
  );
  expect(height).toMatchObject({
    errors: [
      { line: 2, message: 'Height "0" is not a number of pixels.' },
      { line: 3, message: 'Height "tall" is not a number of pixels.' },
    ],
  });

  expect(readTracks(text)).toEqual({
    ok: true,
    tracks: [{ line: 2, request: { url: `${host}/good.bw` } }],
    errors: [
      { line: 3, message: expect.stringContaining("The URL is empty") },
      { line: 4, message: expect.stringContaining('URL: "ftp://data.example.test/s.bw" is not') },
      { line: 5, message: expect.stringContaining('Track type "bigWig 6"') },
      { line: 6, message: expect.stringContaining('Visibility "tall"') },
      { line: 7, message: expect.stringContaining('Color "green"') },
      { line: 8, message: expect.stringContaining('BED columns "bed12"') },
      { line: 9, message: expect.stringContaining('Replicate "1,000" is not a number') },
      { line: 10, message: expect.stringContaining('Treated "yes" is not TRUE or FALSE') },
      { line: 11, message: expect.stringContaining('BAI index URL "data/r.bai" is not') },
      { line: 12, message: expect.stringContaining("The BAI index is given twice") },
      { line: 13, message: expect.stringContaining('"bigwig" isn\'t a file name') },
      { line: 14, message: expect.stringContaining("Two URLs have no name") },
      {
        line: 15,
        message: expect.stringContaining('Color "red=#ff0000" doesn\'t name a methylC channel'),
      },
      { line: 16, message: expect.stringContaining("cpg is given twice") },
      { line: 17, message: expect.stringContaining('depth "grey" is not #RRGGBB or R,G,B') },
      { line: 18, message: expect.stringContaining('"https:/data.example.test/s.bw" is not') },
    ],
    unit: "Row",
  });
});

it.each([
  { problem: "no URL column", header: ["Link", "Title"], error: "one must be URL" },
  {
    problem: "only a metadata field named URL",
    header: ["Title", "URL (number)"],
    error: "one must be URL",
  },
  {
    problem: "two columns for one field",
    header: ["URL", "Replicate", "Replicate (number)"],
    error: 'Columns B and C are both named "Replicate"',
  },
  { problem: "a built-in name twice", header: ["URL", "Color", "color"], error: '"Color"' },
  { problem: "a reserved name", header: ["URL", "id"], error: 'Column B can\'t be named "id"' },
  {
    problem: "a value under an unnamed column",
    header: ["URL", "", "Title"],
    cells: [`${host}/a.bw`, "orphan", "A"],
    error: "Column B has values but no name",
  },
])("refuses a table with $problem", ({ header, cells = [`${host}/a.bw`], error }) => {
  expect(readTracks([row(...header), row(...cells)].join("\n"))).toEqual({
    ok: false,
    error: expect.stringContaining(error),
  });
});
