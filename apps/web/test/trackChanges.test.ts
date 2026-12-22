import { expect, it } from "vitest";
import type { TrackEntry } from "../features/collections/schema";
import {
  applyTrackChange,
  mergeTrackChanges,
  trackChange,
} from "../features/collections/trackChanges";

const liver: TrackEntry = {
  type: "bigwig",
  base: { title: "Liver", display: "full", height: 50, color: "#2266aa" },
  config: { url: "https://example.org/liver.bw", yRange: { min: 0, max: 8 }, fillWithZero: false },
  metadata: { Assay: "DNase-seq", Replicate: 1 },
};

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
