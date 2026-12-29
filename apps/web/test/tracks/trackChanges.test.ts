import { expect, it } from "vitest";
import type { TrackChange, TrackEntry } from "../../features/collections/schema";
import {
  applyTrackChange,
  mergeTrackChanges,
  trackChange,
} from "../../features/collections/trackChanges";

const liver: TrackEntry = {
  type: "bigwig",
  base: { title: "Liver", display: "full", height: 50, color: "#2266aa" },
  config: { url: "https://example.org/liver.bw", yRange: { min: 0, max: 8 }, fillWithZero: false },
  metadata: { Assay: "DNase-seq", Replicate: 1 },
};

const reads: TrackEntry = {
  type: "bam",
  base: { title: "Liver reads", display: "pack", height: 100, color: "#2266aa" },
  config: {
    url: "https://example.org/liver.bam",
    coverage: { show: true, height: 60, graph: "bars", scale: { mode: "auto" } },
    junctions: { show: true, maximumSpan: 5000 },
  },
};
const withCoverage = (coverage: Record<string, unknown>): TrackEntry =>
  ({
    ...reads,
    config: { ...reads.config, coverage: { ...(reads.config.coverage as object), ...coverage } },
  }) as TrackEntry;

it.each<{ edit: string; after: TrackEntry; change: ReturnType<typeof trackChange> }>([
  { edit: "nothing", after: structuredClone(liver), change: undefined },
  {
    edit: "a base field",
    after: { ...liver, base: { ...liver.base, color: "#cc0000" } },
    change: { base: { color: "#cc0000" } },
  },
  {
    edit: "a renamed metadata field",
    after: { ...liver, metadata: { Method: "DNase-seq", Replicate: 1 } },
    change: { metadata: { set: { Method: "DNase-seq" }, remove: ["Assay"] } },
  },
  {
    edit: "its last metadata",
    after: { type: liver.type, base: liver.base, config: liver.config },
    change: { metadata: { remove: ["Assay", "Replicate"] } },
  },
  {
    edit: "its type, with the type's own settings",
    after: {
      ...liver,
      type: "dynseq",
      config: { url: liver.config.url, twoBitUrl: "https://example.org/hg38.2bit" },
    },
    change: {
      type: "dynseq",
      config: {
        set: { twoBitUrl: "https://example.org/hg38.2bit" },
        remove: ["yRange", "fillWithZero"],
      },
    },
  },
])("carries only what an edit changes: $edit", ({ after, change }) => {
  expect(trackChange(liver, after)).toEqual(change);
  if (change) expect(applyTrackChange(liver, change)).toEqual(after);
});

it("keeps what another tab set in a group of settings, saving and undoing one of them", () => {
  const taller = withCoverage({ height: 80 });
  const line = withCoverage({ graph: "line" });
  const saved = applyTrackChange(line, trackChange(reads, taller)!);
  expect(saved).toEqual(withCoverage({ height: 80, graph: "line" }));
  expect(applyTrackChange(saved, trackChange(taller, reads)!)).toEqual(line);
});

it("keeps the other files of a methylC track when one of them changes", () => {
  const urls = (cpg: string, depth: string) => ({
    plusStrand: { cpg: { url: cpg }, depth: { url: "a" } },
    minusStrand: { cpg: { url: "b" }, depth: { url: depth } },
  });
  const methylation = (cpg: string, depth: string): TrackEntry => ({
    ...reads,
    type: "methylc",
    config: { urls: urls(cpg, depth) },
  });
  const change = trackChange(methylation("old", "old"), methylation("new", "old"))!;
  expect(applyTrackChange(methylation("old", "new"), change)).toEqual(methylation("new", "new"));
});

it("changes a setting that is one choice whole, even inside a group", () => {
  const fixed = withCoverage({ scale: { mode: "fixed", forwardMax: 5 } });
  const other = withCoverage({ scale: { mode: "fixed", reverseMax: 9 } });
  expect(applyTrackChange(other, trackChange(fixed, reads)!)).toEqual(reads);
  const ranged = { ...liver, config: { ...liver.config, yRange: { min: 0, max: 20 } } };
  expect(trackChange(liver, ranged)).toEqual({ config: { set: { yRange: { min: 0, max: 20 } } } });
});

it("treats a setting cleared to undefined as removed", () => {
  const config = { ...liver.config, yRange: undefined } as unknown as TrackEntry["config"];
  expect(trackChange(liver, { ...liver, config })).toEqual({ config: { remove: ["yRange"] } });
});

it("merges two changes into one that does both, the later winning", () => {
  const first = {
    base: { color: "#cc0000", height: 20 },
    config: { set: { fillWithZero: true }, remove: ["yRange"] },
    metadata: { set: { Method: "ATAC-seq" }, remove: ["Assay"] },
  };
  const second = {
    base: { color: "#00cc00" },
    config: { set: { yRange: { min: 1, max: 2 } }, remove: ["fillWithZero"] },
    metadata: { set: { Assay: "ATAC-seq" }, remove: ["Method"] },
  };
  const merged = mergeTrackChanges(first, second);
  expect(applyTrackChange(liver, merged)).toEqual(
    applyTrackChange(applyTrackChange(liver, first), second),
  );
  expect(merged.config).toEqual({
    set: { yRange: { min: 1, max: 2 } },
    remove: ["fillWithZero"],
  });
});

it.each<{ order: string; first: TrackChange; second: TrackChange }>([
  {
    order: "two settings of a group",
    first: { config: { groups: { coverage: { set: { height: 80 } } } } },
    second: { config: { groups: { coverage: { set: { graph: "line" }, remove: ["scale"] } } } },
  },
  {
    order: "a group set whole, then one of its settings",
    first: { config: { set: { coverage: { height: 80, graph: "bars" } } } },
    second: { config: { groups: { coverage: { set: { graph: "line" } } } } },
  },
  {
    order: "one of a group's settings, then the group set whole",
    first: { config: { groups: { coverage: { set: { height: 80 } } } } },
    second: { config: { set: { coverage: { graph: "line" } } } },
  },
  {
    order: "a group removed, then one of its settings",
    first: { config: { remove: ["coverage"] } },
    second: { config: { groups: { coverage: { set: { graph: "line" } } } } },
  },
])("merges changes to $order", ({ first, second }) => {
  expect(applyTrackChange(reads, mergeTrackChanges(first, second))).toEqual(
    applyTrackChange(applyTrackChange(reads, first), second),
  );
});
