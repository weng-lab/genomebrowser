import { readdirSync } from "node:fs";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { describe, expect, it } from "vitest";
import {
  libraryCollections,
  libraryTrackSetTitle,
  loadLibraryFile,
  readLibraryCollection,
} from "../features/collections/library";
import { pathView, viewPath } from "../features/collections/routes";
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

  it.each([
    ["gencode/gencode-genes", "gene-annotations/gencode-genes"],
    ["ucsc/mane", "gene-annotations/mane"],
    ["ucsc/ncbi-refseq", "gene-annotations/ncbi-refseq"],
    ["ucsc/dgv-plus", "variants-and-associations/dgv-plus"],
    ["ucsc/gwas-catalog", "variants-and-associations/gwas-catalog"],
    ["ucsc/ucsc-assembly-repeats", "ucsc-assembly-repeats"],
  ])("resolves the old Library path %s to %s", (previous, current) => {
    const base = "/collections/library";
    const view = pathView(`${base}/${previous}`);
    expect(view.kind).toBe("libraryCollection");
    expect(viewPath(view)).toBe(`${base}/${current}`);
    expect(pathView(`${base}/${current}`)).toEqual(view);
  });

  it("offers HGNC as a standalone hg38 annotation in Gene Annotations", async () => {
    expect(libraryCollections("hg38").find(({ id }) => id === "hgnc")).toMatchObject({
      name: "HGNC",
      group: { id: "gene-annotations" },
      trackCount: 1,
    });
    expect(libraryCollections("mm10").some(({ id }) => id === "hgnc")).toBe(false);
    const { tracks } = await readLibraryCollection("hgnc");
    expect(tracks[0].entry).toMatchObject({ type: "hgnc", base: { display: "pack" } });
    expect(libraryTrackSetTitle(tracks.map(({ id }) => id))).toBeUndefined();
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

    const dgv = ["dgvMerged", "dgvSupporting", "dgvGold"].map((id) => `dgv-plus::${id}`);
    expect(libraryTrackSetTitle(dgv)).toBe("DGV Structural Variation");
    expect(libraryTrackSetTitle(dgv.slice(1))).toBeUndefined();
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
