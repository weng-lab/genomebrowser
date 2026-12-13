import { readdirSync } from "node:fs";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { describe, expect, it } from "vitest";
import {
  findLibraryTracks,
  libraryCollections,
  loadLibraryFile,
  readLibraryCollection,
} from "../features/collections/library";

type LibraryFile = {
  id: string;
  assembly: string;
  label: string;
  description?: string;
  grouping?: string[];
};

describe("Library", () => {
  it("lists every file once, as the file describes itself, and each is a valid track collection", async () => {
    const listed = libraryCollections();
    const folder = new URL("../features/collections/library/", import.meta.url);
    const files = readdirSync(folder).filter((name) => name.endsWith(".json"));
    expect(new Set(listed.map(({ id }) => id)).size).toBe(files.length);
    expect(listed).toHaveLength(files.length);

    for (const collection of listed) {
      const file = await loadLibraryFile(collection.id);
      expect(() => validateTrackCollection(file, firstPartyTrackModules)).not.toThrow();
      const { id, assembly, label, description, grouping = [] } = file as LibraryFile;
      const read = await readLibraryCollection(collection.id);
      expect(read.grouping).toEqual(grouping);
      expect(collection).toMatchObject({
        id,
        assembly,
        name: label,
        description,
        trackCount: read.tracks.length,
      });
    }
  });

  it("names each track by its qualified track ID, and finds tracks by it", async () => {
    const { tracks } = await readLibraryCollection("encode-aggregate-signals");
    expect(new Set(tracks.map(({ id }) => id)).size).toBe(tracks.length);
    expect(tracks[0]).toMatchObject({
      id: "encode-aggregate-signals::dnase",
      collectionId: "encode-aggregate-signals",
      entry: { type: "bigwig", base: { title: "Aggregate DNase, all ENCODE biosamples" } },
    });

    const found = await findLibraryTracks([
      "encode-aggregate-signals::dnase",
      "encode-aggregate-signals::missing",
      "missing::dnase",
    ]);
    expect([...found.keys()]).toEqual(["encode-aggregate-signals::dnase"]);
    expect(found.get("encode-aggregate-signals::dnase")).toMatchObject({
      assembly: "hg38",
      entry: { base: { title: "Aggregate DNase, all ENCODE biosamples" } },
    });
  });

  it("parses a Library file once for every lookup that names it", async () => {
    const id = "encode-aggregate-signals::dnase";
    const first = await findLibraryTracks([id]);
    const second = await findLibraryTracks([id, "encode-aggregate-signals::atac"]);
    // The same parsed entry, not one parsed again.
    expect(second.get(id)?.entry).toBe(first.get(id)?.entry);
  });
});
