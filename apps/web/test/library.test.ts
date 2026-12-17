import { readdirSync } from "node:fs";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { describe, expect, it } from "vitest";
import {
  libraryCollections,
  libraryTrackSet,
  loadLibraryFile,
  readLibraryCollection,
} from "../features/collections/library";
import { trackFile } from "../features/collections/trackFile";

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
    const files = readdirSync(folder, { recursive: true }).filter((name) =>
      String(name).endsWith(".json"),
    );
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

  it("names each track by its qualified track ID", async () => {
    const { tracks } = await readLibraryCollection("encode-aggregate-signals");
    expect(new Set(tracks.map(({ id }) => id)).size).toBe(tracks.length);
    expect(tracks[0]).toMatchObject({
      id: "encode-aggregate-signals::dnase",
      collectionId: "encode-aggregate-signals",
      entry: { type: "bigwig", base: { title: "Aggregate DNase, all ENCODE biosamples" } },
    });
  });

  it("names a track set only for every track of a collection that adds as one", () => {
    const curated = "ncbi-refseq::curated";
    const all = "ncbi-refseq::all";
    expect(libraryTrackSet([curated, all])).toEqual({ title: "NCBI RefSeq" });
    expect(libraryTrackSet([all, curated])).toEqual({ title: "NCBI RefSeq" });
    // One of its tracks, or its tracks with another collection's, stay plain tracks.
    expect(libraryTrackSet([curated])).toBeUndefined();
    expect(libraryTrackSet([curated, curated])).toBeUndefined();
    expect(libraryTrackSet([curated, all, "mane::select-plus-clinical"])).toBeUndefined();
    // Collections not marked add their tracks as plain tracks.
    expect(
      libraryTrackSet([
        "gencode-genes::gencode-50-basic",
        "gencode-genes::gencode-40-comprehensive",
      ]),
    ).toBeUndefined();
    expect(libraryTrackSet([])).toBeUndefined();
    const dgv = ["dgvMerged", "dgvSupporting", "dgvGold"].map((id) => `dgvPlus::${id}`);
    expect(libraryTrackSet(dgv)).toEqual({ id: "dgvPlus", title: "DGV Structural Variation" });
    expect(libraryTrackSet(dgv.slice(1))).toBeUndefined();
  });

  it("names a methylC track's file by all of its files, so swapped strands show other data", async () => {
    const [methylc] = (await readLibraryCollection("mohd-wgbs")).tracks;
    const { plusStrand, minusStrand } = (
      methylc.entry.config as { urls: Record<string, Record<string, { url: string }>> }
    ).urls;
    const swapped = {
      type: "methylc",
      config: {
        urls: {
          plusStrand: { ...plusStrand, cpg: minusStrand.cpg },
          minusStrand: { ...minusStrand, cpg: plusStrand.cpg },
        },
      },
    };
    expect(trackFile(methylc.entry)).toContain(plusStrand.cpg.url);
    expect(trackFile(methylc.entry)).toContain(minusStrand.cpg.url);
    expect(trackFile(swapped)).not.toBe(trackFile(methylc.entry));
  });
});
