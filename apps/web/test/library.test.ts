import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { describe, expect, it } from "vitest";
import {
  findLibraryTrack,
  libraryCollectionFiles,
  libraryCollections,
  libraryTracks,
} from "../features/collections/library";

describe("Library", () => {
  it("holds valid track collections", () => {
    for (const file of libraryCollectionFiles) {
      expect(() => validateTrackCollection(file, firstPartyTrackModules)).not.toThrow();
    }
  });

  it("names each track by its qualified track ID, with a unique ID per collection", () => {
    const collections = libraryCollections("hg38");
    expect(new Set(collections.map(({ id }) => id)).size).toBe(collections.length);
    const tracks = libraryTracks("hg38");
    expect(tracks.map(({ id }) => id)).toEqual(collections.flatMap(({ trackIds }) => trackIds));
    expect(new Set(tracks.map(({ id }) => id)).size).toBe(tracks.length);
    expect(findLibraryTrack("encode-aggregate-signals::dnase")).toMatchObject({
      assembly: "hg38",
      entry: { type: "bigwig", base: { title: "Aggregate DNase, all ENCODE biosamples" } },
    });
  });
});
