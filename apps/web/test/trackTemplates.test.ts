import { strFromU8, unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readTrackFile, readTracks } from "../features/browser/trackInput";
import {
  bigBedPresetSchema,
  trackVisibilitySchema,
  urlTrackTypeLabels,
} from "../features/browser/urlTrackTypes";
import { maxSessionTracks } from "../features/browser/limits";

const host = "https://data.example.test";
const workbooks = ["genome-browser-tracks-template.xlsx", "genome-browser-tracks-example.xlsx"];

const workbookBytes = (name: string) =>
  readFileSync(join(import.meta.dirname, "../public/templates", name));

/** A workbook the Add tracks dialog links, as the paste box holds it after uploading. */
async function workbookText(name: string) {
  const read = await readTrackFile(new File([workbookBytes(name)], name));
  if (!read.ok) {
    throw new Error(read.error);
  }
  return read.text;
}

/** The values each dropdown on a workbook's Tracks sheet offers, by the cells it covers. */
function dropdowns(name: string) {
  const sheet = strFromU8(unzipSync(workbookBytes(name))["xl/worksheets/sheet1.xml"]);
  const lists = sheet.matchAll(
    /<dataValidation\b[^>]*\bsqref="([^"]+)"[^>]*><formula1>"([^"]*)"<\/formula1>/g,
  );
  return Object.fromEntries([...lists].map(([, cells, values]) => [cells, values.split(",")]));
}

it("reads each of the template's columns as the track setting it names", async () => {
  const header = await workbookText("genome-browser-tracks-template.xlsx");
  const track = [`${host}/r.bam`, "Reads", "BAM", "pack", "#3366cc", "bed6", `${host}/r.bai`];

  expect(readTracks(`${header}\n${track.join("\t")}`)).toEqual({
    ok: true,
    tracks: [
      {
        line: 2,
        request: {
          url: `${host}/r.bam`,
          title: "Reads",
          type: "bam",
          visibility: "pack",
          color: "#3366cc",
          bedSchema: "bed6",
          indexUrl: `${host}/r.bai`,
        },
      },
    ],
    errors: [],
    unit: "Row",
  });
});

it("reads every track in the example, with no row the dialog would refuse", async () => {
  const read = readTracks(await workbookText("genome-browser-tracks-example.xlsx"));

  expect(read).toMatchObject({ ok: true, errors: [], unit: "Row" });
  expect(read.ok && read.tracks.length).toBeGreaterThan(0);
});

// The generator writes these values in Python, so a value that drifts from the reader fails here.
it.each(workbooks)(
  "offers the reader's values in %s's dropdowns, on one row per session track",
  async (name) => {
    const [header] = (await workbookText(name)).split("\n");
    const rows = (title: string) => {
      const letter = String.fromCodePoint(65 + header.split("\t").indexOf(title));
      return `${letter}2:${letter}${maxSessionTracks + 1}`;
    };

    expect(dropdowns(name)).toEqual({
      [rows("Type")]: Object.values(urlTrackTypeLabels),
      [rows("Visibility")]: trackVisibilitySchema.options,
      [rows("BED columns")]: bigBedPresetSchema.options,
    });
  },
);
