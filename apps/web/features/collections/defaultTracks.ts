import type { TrackEntry } from "./schema";

/**
 * The tracks an account's Default tracks starts with, for each assembly the app supports: the
 * built-in collections are made only for these. The entries are complete, as the server that
 * stores them doesn't load the track modules; a test checks them against the starting tracks of
 * `createStores`. The ruler isn't here: the app adds it to every new session. When this list
 * changes, a migration can give the new one to the accounts whose Default tracks nobody changed,
 * whose `updated_at` still equals `created_at`.
 */
export const startingDefaultTracks: Readonly<Record<string, readonly TrackEntry[]>> = {
  hg38: [
    {
      type: "gene",
      base: { title: "GENCODE 50 basic", display: "merged", height: 12, color: "#4b9560" },
      config: {
        url: "https://users.wenglab.org/niship/gencodefiles/human.gencode.v50.basic.annotation.bb",
        tagColors: [{ tag: "MANE_Select", color: "#000000" }],
        highlightColor: "#000000",
        rowHeight: 12,
      },
    },
    {
      type: "ccre-bigbed",
      base: { title: "Human cCREs", display: "dense", height: 12, color: "#4b9560" },
      config: { url: "https://downloads.wenglab.org/GRCh38-cCREs.DCC.bigBed", rowHeight: 12 },
    },
  ],
  mm10: [
    {
      type: "gene",
      base: {
        title: "GENCODE M25 basic",
        display: "merged",
        height: 12,
        color: "#4b9560",
      },
      config: {
        url: "https://users.wenglab.org/niship/gencodefiles/mouse.gencode.vM25.basic.annotation.bb",
        tagColors: [
          {
            tag: "MANE_Select",
            color: "#000000",
          },
        ],
        highlightColor: "#000000",
        rowHeight: 12,
      },
    },
    {
      type: "ccre-bigbed",
      base: {
        title: "Mouse cCREs",
        display: "dense",
        height: 12,
        color: "#4b9560",
      },
      config: {
        url: "https://downloads.wenglab.org/mm10-cCREs.DCC.bigBed",
        rowHeight: 12,
      },
    },
  ],
};
