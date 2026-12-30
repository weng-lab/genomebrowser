import type { TrackMetadata } from "@weng-lab/genomebrowser";
import { describe, expect, it } from "vitest";
import type { CheckedFiles } from "../../features/browser/urlTracks";
import type { TrackEntry } from "../../features/collections/schema";
import {
  cellEdit,
  cellValue,
  fieldNameProblem,
  renameField,
  tableFields,
  type TrackTableRow,
} from "../../features/collections/tableRows";
import {
  editEntry,
  entryColor,
  entryTypes,
  switchEntry,
  updateEntry,
  updateForOther,
} from "../../features/collections/trackEdits";

const signal: TrackEntry = {
  type: "bigwig",
  base: { title: "Liver", display: "full", height: 80, color: "#2266aa" },
  config: { url: "https://example.org/liver.bw", fillWithZero: false },
  metadata: { Assay: "ATAC", Replicate: 1 },
};
const regions: TrackEntry = {
  type: "bigbed",
  base: { title: "Peaks", display: "squish", height: 36, color: "#aa2266" },
  config: { url: "https://example.org/peaks.bb", rowHeight: 12, bedSchema: "bed6" },
};
const layers = {
  assembly: "hg38",
  primary: { id: "liver", label: "Liver", color: "#2266aa" },
  overlays: [{ id: "lung", label: "Lung", color: "#aa2266", url: "https://example.org/lung.bw" }],
};
const layered: TrackEntry = { ...signal, config: { ...signal.config, signal: layers } };
const bam: TrackEntry = {
  type: "bam",
  base: { title: "Reads", display: "full", height: 14, color: "#446688" },
  config: { url: "https://example.org/reads.bam" },
};

describe("editing a saved track from the table", () => {
  it.each([
    { edit: "an emptied title", change: { title: "  " }, base: {} },
    { edit: "a title", change: { title: " Lung " }, base: { title: "Lung" } },
    { edit: "a display its type lacks", change: { display: "squish" }, base: {} },
    { edit: "an emptied color", change: { color: undefined }, base: { color: "#2266aa" } },
    { edit: "a height too short", change: { height: 3 }, base: { height: 20 } },
    { edit: "an emptied height", change: { height: undefined }, base: { height: 80 } },
  ])("keeps $edit within what its type takes", ({ change, base }) => {
    expect(editEntry(signal, change)).toEqual({ ...signal, base: { ...signal.base, ...base } });
  });

  it("keeps a type's rows as its height changes, and leaves a type that sizes itself alone", () => {
    const { base, config } = editEntry(regions, { height: 60 });
    expect([base.height, config.rowHeight]).toEqual([60, 20]);
    // Three rows take at least a pixel each.
    expect(editEntry(regions, { height: 1 }).base.height).toBe(3);
    expect(editEntry(bam, { height: 60 })).toEqual(bam);
  });

  it("sets and removes metadata, leaving none rather than an empty set", () => {
    expect(editEntry(signal, { metadata: { Assay: undefined, Donor: "D1" } }).metadata).toEqual({
      Replicate: 1,
      Donor: "D1",
    });
    const bare = editEntry(signal, { metadata: { Assay: undefined, Replicate: undefined } });
    expect(bare).not.toHaveProperty("metadata");
  });
});

it("refuses a setting the type can't have, leaving the track as it was", () => {
  const { entry, result } = updateEntry(signal, { config: { yRange: "wide" } });
  expect(result).toMatchObject({ ok: false, code: "INVALID_TRACK" });
  expect(entry).toBe(signal);
});

describe("changing the other selected tracks of a type", () => {
  it("leaves out the title and the files, which are each track's own", () => {
    expect(
      updateForOther(
        signal,
        {
          base: { title: "New", color: "#000000" },
          config: { url: "https://example.org/new.bw", fillWithZero: true },
        },
        signal,
      ),
    ).toEqual({ base: { color: "#000000" }, config: { fillWithZero: true } });
    expect(updateForOther(signal, { base: { title: "New" } }, signal)).toBeUndefined();
    expect(updateForOther(regions, { config: { bedSchema: "bed9" } }, regions)).toBeUndefined();
  });

  it("leaves a BigWig's layered signals, and restoring their defaults, on their own track", () => {
    const picked = { ...layers, selectedSources: ["lung"] };
    expect(updateForOther(layered, { config: { signal: picked } }, signal)).toBeUndefined();
    const defaults = {
      base: { height: 50, color: "#aa2266", display: "full" },
      config: { signal: layers, yRange: undefined, smoothing: undefined },
    };
    expect(updateForOther(layered, defaults, signal)).toBeUndefined();
    // Its other settings carry over as any track's do.
    expect(updateForOther(layered, { config: { smoothing: 2 } }, signal)?.config).toEqual({
      smoothing: 2,
    });
  });

  it("carries only what changed of a group of settings, keeping the rest of each track's own", () => {
    const edited = { ...bam, config: { ...bam.config, coverage: { show: true, height: 40 } } };
    const other = { ...bam, config: { ...bam.config, coverage: { show: false, height: 90 } } };
    const update = { config: { coverage: { show: true, height: 60 } } };
    expect(updateForOther(edited, update, other)?.config).toEqual({
      coverage: { show: false, height: 60 },
    });
  });
});

it("fixes the type and color of a BigWig only while it layers several signals", () => {
  expect([entryTypes(layered), entryColor(layered)]).toEqual([[], undefined]);
  // The Library's conservation scores have `signal` for their label, and one file.
  const alone = { ...signal, config: { ...signal.config, signal: { ...layers, overlays: [] } } };
  for (const entry of [signal, alone])
    expect([entryTypes(entry), entryColor(entry)]).toEqual([["bigwig", "dynseq"], "#2266aa"]);
});

describe("changing a track's type", () => {
  // What checking a BigWig for dynseq gives.
  const config = { url: signal.config.url, twoBitUrl: "https://example.org/hg38.2bit" };
  const files: CheckedFiles = { type: "dynseq", fileTitle: "liver", config };

  it("keeps the settings both types have, there and back", () => {
    const custom: TrackEntry = {
      ...signal,
      base: { ...signal.base, display: "dense", height: 120 },
      config: { ...signal.config, yRange: { min: 0, max: 5 }, smoothing: 4 },
    };
    const scores = switchEntry(custom, files, undefined);
    expect(scores).toEqual({
      ...custom,
      type: "dynseq",
      config: { ...custom.config, twoBitUrl: config.twoBitUrl },
    });
    const back: CheckedFiles = {
      type: "bigwig",
      fileTitle: "liver",
      config: { url: config.url as string },
    };
    expect(switchEntry(scores, back, undefined)).toEqual(custom);
  });

  it("starts what only the new type has as the type does, or as it was before", () => {
    const tall = { ...regions, base: { ...regions.base, height: 60 } };
    const bed = { url: regions.config.url as string };
    const genes = switchEntry(tall, { type: "gene", fileTitle: "peaks", config: bed }, undefined);
    // Three rows stay three rows. Genes have no squish display, and start full.
    expect(genes.base).toEqual({ ...tall.base, display: "full" });
    expect(genes.config).toMatchObject({ ...bed, rowHeight: 12, highlightColor: "#000000" });
    expect(genes.config).not.toHaveProperty("bedSchema");

    const taller = { ...genes, base: { ...genes.base, height: 90 } };
    const back: CheckedFiles = { type: "bigbed", fileTitle: "peaks", config: bed };
    // The height is the track's now; the columns and display are what it had as regions.
    expect(switchEntry(taller, back, tall)).toEqual({
      ...tall,
      base: { ...tall.base, height: 90 },
    });
  });

  it("brings back the type's earlier settings only for the same file", () => {
    const earlier: TrackEntry = {
      type: "dynseq",
      base: { title: "Before", display: "full", height: 120, color: "#000000" },
      config: { ...config, twoBitUrl: "https://example.org/own.2bit", yRange: { max: 9 } },
    };
    // Only what a Signal track doesn't have: the y-axis range it has since lost stays gone.
    expect(switchEntry(signal, files, earlier)).toEqual({
      ...signal,
      type: "dynseq",
      config: { ...signal.config, twoBitUrl: "https://example.org/own.2bit" },
    });
    const moved = { ...earlier, config: { ...earlier.config, url: "https://example.org/old.bw" } };
    expect(switchEntry(signal, files, moved).config.twoBitUrl).toBe(config.twoBitUrl);
  });
});

describe("the table's metadata fields", () => {
  it("lists fields as tracks first use them, read as their values are or as chosen", () => {
    const tracks: { metadata?: TrackMetadata }[] = [
      { metadata: { Assay: "ATAC", Replicate: 1 } },
      { metadata: { Paired: true, Replicate: "2b", Empty: null } },
      {},
    ];
    expect(tableFields(tracks, [{ name: "Lane", kind: "number" }])).toEqual([
      { name: "Assay", kind: "text" },
      { name: "Replicate", kind: "text" },
      { name: "Paired", kind: "boolean" },
      { name: "Lane", kind: "number" },
    ]);
    expect(tableFields(tracks, [{ name: "Assay", kind: "number" }])[0].kind).toBe("number");
  });

  it("refuses names a field can't have", () => {
    const fields = tableFields([signal]);
    expect(fieldNameProblem(" ", fields)).toBe("Enter a name.");
    expect(fieldNameProblem("title", fields)).toContain("reserved");
    expect(fieldNameProblem("__proto__", fields)).toContain("reserved");
    expect(fieldNameProblem(" Assay ", fields)).toBe("There's already a field named Assay.");
    expect(fieldNameProblem("Donor", fields)).toBeUndefined();
  });

  it("renames a field in its place", () => {
    expect(Object.entries(renameField({ A: 1, B: 2, C: 3 }, "B", "Z"))).toEqual([
      ["A", 1],
      ["Z", 2],
      ["C", 3],
    ]);
  });

  it.each([
    [" 4 ", "number", 4],
    ["four", "number", undefined],
    ["TRUE", "boolean", true],
    ["", "text", undefined],
    [" Liver ", "text", "Liver"],
  ] as const)("reads %j typed in a %s field as %j", (typed, kind, value) => {
    expect(cellValue(typed, kind)).toBe(value);
  });

  it("makes no edit of a cell opened and left as it was", () => {
    const row = {
      title: "Liver",
      metadata: signal.metadata,
      types: [],
    } as unknown as TrackTableRow;
    // A text column's editor holds a number as text.
    const left = { ...row, metadata: { Assay: "ATAC", Replicate: "1" } };
    const fields = [
      { name: "Assay", kind: "text" },
      { name: "Replicate", kind: "text" },
    ] as const;
    expect(cellEdit(left, row, fields)).toEqual({});
    expect(cellEdit({ ...row, metadata: { Assay: "", Replicate: 1 } }, row, fields)).toEqual({
      metadata: { Assay: undefined },
    });
  });
});
