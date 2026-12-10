import { describe, expect, it } from "vitest";
import { compileTrackCollections } from "../src/TrackSelect/collection/collectionCompilation";
import type { TrackCollection } from "@weng-lab/genomebrowser";

const collection = {
  version: 1,
  assembly: "hg38",
  id: "catalog",
  label: "Catalog",
  grouping: ["assay"],
  tracks: [
    {
      base: {
        id: "one",
        title: "Track one",
      },
      type: "signal",
      config: { url: "one" },
      metadata: { assay: "RNA", id: "metadata-id" },
    },
  ],
} satisfies TrackCollection;

describe("TrackSelect collection compilation", () => {
  it("prebuilds collection records and global identity indexes", () => {
    const compiled = compileTrackCollections([collection]);
    const record = compiled.records[0];

    expect(record.rows).toEqual([
      {
        assay: "RNA",
        id: "catalog::one",
        title: "Track one",
        type: "signal",
        track: collection.tracks[0],
      },
    ]);
    expect(record.trackIds).toEqual(new Set(["catalog::one"]));
    expect(record.grouping).toEqual(["assay"]);
    // A metadata `id` would be hidden behind the track's own, so it gets no column.
    expect(record.fields).toEqual(["assay"]);
    expect(compiled.recordsById.get("catalog")).toBe(record);
    expect(compiled.tracksById.get("catalog::one")).toEqual({
      collectionId: "catalog",
      qualifiedTrackId: "catalog::one",
      track: collection.tracks[0],
    });
    expect(compiled.key).toBe('["catalog",["one"]]');
  });

  it("rejects duplicate collection and qualified track IDs while compiling", () => {
    expect(() => compileTrackCollections([collection, { ...collection }])).toThrow(
      "Duplicate track collection id: catalog",
    );
    expect(() =>
      compileTrackCollections([
        { ...collection, tracks: [collection.tracks[0], { ...collection.tracks[0] }] },
      ]),
    ).toThrow("Duplicate collection track id: catalog::one");
  });

  it("creates distinct keys when IDs contain key delimiters", () => {
    const combinedId = compileTrackCollections([
      {
        ...collection,
        tracks: [
          { ...collection.tracks[0], base: { ...collection.tracks[0].base, id: "one,two" } },
        ],
      },
    ]);
    const separateIds = compileTrackCollections([
      {
        ...collection,
        tracks: [
          collection.tracks[0],
          { ...collection.tracks[0], base: { ...collection.tracks[0].base, id: "two" } },
        ],
      },
    ]);

    expect(combinedId.key).not.toBe(separateIds.key);
  });
});
