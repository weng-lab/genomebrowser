import { readdirSync } from "node:fs";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { describe, expect, it } from "vitest";
import {
  findLibraryOrigins,
  findLibraryTracks,
  libraryCollections,
  libraryTrackSetTitle,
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

  it("names a track set only for every track of a collection that adds as one", () => {
    const curated = "ncbi-refseq::curated";
    const all = "ncbi-refseq::all";
    expect(libraryTrackSetTitle([curated, all])).toBe("NCBI RefSeq");
    expect(libraryTrackSetTitle([all, curated])).toBe("NCBI RefSeq");
    // One of its tracks, or its tracks with another collection's, stay plain tracks.
    expect(libraryTrackSetTitle([curated])).toBeUndefined();
    expect(libraryTrackSetTitle([curated, curated])).toBeUndefined();
    expect(libraryTrackSetTitle([curated, all, "mane::select-plus-clinical"])).toBeUndefined();
    // Collections not marked add their tracks as plain tracks.
    expect(
      libraryTrackSetTitle([
        "gencode-genes::gencode-50-basic",
        "gencode-genes::gencode-40-comprehensive",
      ]),
    ).toBeUndefined();
    expect(libraryTrackSetTitle([])).toBeUndefined();
  });

  it("parses a Library file once for every lookup that names it", async () => {
    const id = "encode-aggregate-signals::dnase";
    const first = await findLibraryTracks([id]);
    const second = await findLibraryTracks([id, "encode-aggregate-signals::atac"]);
    // The same parsed entry, not one parsed again.
    expect(second.get(id)?.entry).toBe(first.get(id)?.entry);
  });

  it("finds the Library tracks that show a session's files, matching a methylC track by every file", async () => {
    const [dnase] = (await readLibraryCollection("encode-aggregate-signals")).tracks;
    const [methylc] = (await readLibraryCollection("mohd-wgbs")).tracks;
    const { plusStrand, minusStrand } = (
      methylc.entry.config as { urls: Record<string, Record<string, { url: string }>> }
    ).urls;
    const file = (track: { type: string; config: unknown }) => trackFile(track) ?? "";

    expect(
      await findLibraryOrigins("hg38", [
        file(dnase.entry),
        file(methylc.entry),
        "bigwig https://example.test/other.bw",
      ]),
    ).toEqual({ [file(dnase.entry)]: dnase.id, [file(methylc.entry)]: methylc.id });
    // The same files with the strands' CpG files swapped show other data.
    const swapped = {
      type: "methylc",
      config: {
        urls: {
          plusStrand: { ...plusStrand, cpg: minusStrand.cpg },
          minusStrand: { ...minusStrand, cpg: plusStrand.cpg },
        },
      },
    };
    expect(await findLibraryOrigins("hg38", [file(swapped)])).toEqual({});
    expect(await findLibraryOrigins("mm10", [file(dnase.entry)])).toEqual({});
  });
});
