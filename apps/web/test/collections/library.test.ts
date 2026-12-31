import { readdirSync } from "node:fs";
import { validateTrackCollection } from "@weng-lab/genomebrowser";
import { firstPartyTrackModules } from "@weng-lab/genomebrowser-tracks";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { gnomadDatasetUrls } from "@weng-lab/genomebrowser-tracks/gnomad";
import { describe, expect, it } from "vitest";
import { urlTrackTypeSchema } from "../../features/browser/urlTrackTypes";
import { browserSnapshotSchema } from "../../features/browser/snapshot";
import { trackEntrySchema } from "../../features/collections/schema";
import {
  libraryCollections,
  libraryGroups,
  libraryTrackSetTitle,
  loadLibraryFile,
  readLibraryCollection,
} from "../../features/collections/library";
import { collections as encodeCollections } from "../../features/collections/library/encode/index";
import { matchesWords } from "../../features/collections/search";
import { pathView, viewPath } from "../../features/collections/routes";
import { shortTrackLabels } from "../../features/collections/views";
import { librarySearchSchema } from "../../features/collections/librarySearch";
import { createLibrarySearches } from "../../features/collections/server/librarySearch";
import { checkTracksFromUrls } from "../../features/browser/urlTracks";
import { trackFile } from "../../features/collections/trackFile";
import { findLibraryOnlyTrack } from "../../features/collections/libraryOnlyTracks";
import { GET as searchLibraryRoute } from "../../app/api/library/search/route";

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
    const folder = new URL("../../features/collections/library/", import.meta.url);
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

  it("groups hg38 collections by topic and lists the ENCODE collections under SCREEN", () => {
    const groups = libraryGroups("hg38");
    expect(groups.some(({ id }) => id === "encode")).toBe(false);
    const screen = groups.find(({ id }) => id === "screen");
    expect(screen?.collections.map(({ id }) => id)).toEqual([
      "ccres",
      "encode-aggregate-signals",
      ...encodeCollections.map(({ id }) => id),
    ]);
    expect(
      groups
        .filter(({ id }) => !["mohd", "screen"].includes(id))
        .map(({ name, collections }) => [name, collections.map(({ name }) => name)]),
    ).toEqual([
      ["Gene Annotations", ["GENCODE", "MANE", "NCBI RefSeq", "HGNC"]],
      ["Regulation and Epigenomics", ["Layered ENCODE4 H3K27ac"]],
      ["Evolutionary Conservation", ["Conservation"]],
      ["Population Variation", ["dbSNP", "gnomAD", "DGV Structural Variation"]],
      ["Clinical and Disease Associations", ["ClinVar", "ClinGen", "GWAS Catalog"]],
      [
        "Repeats and Genome Quality",
        ["Repeat Annotations", "Problematic Regions", "Assembly Gaps"],
      ],
    ]);
  });

  it.each([
    ["encode", "screen"],
    ["gencode", "gene-annotations"],
    ["ucsc", "repeats-genome-quality"],
  ])("redirects the old %s group to its new Library landing page", (legacy, group) => {
    expect(viewPath(pathView(`/collections/library/${legacy}`))).toBe(
      `/collections/library/${group}`,
    );
  });

  it("uses the new group in paths to existing Library collections", () => {
    expect(viewPath(pathView("/collections/library/encode/encode-aggregate-signals"))).toBe(
      "/collections/library/screen/encode-aggregate-signals",
    );
    expect(viewPath(pathView("/collections/library/gencode/gencode-genes"))).toBe(
      "/collections/library/gene-annotations/gencode-genes",
    );
    expect(viewPath(pathView("/collections/library/ucsc/mane"))).toBe(
      "/collections/library/gene-annotations/mane",
    );
  });

  it.each([
    ["dbsnp155", "dbSNP", ["dbSnp155", "dbSnp155Common"]],
    ["clinvar", "ClinVar", ["clinvarMain", "clinvarCnv", "clinvarSubLolly"]],
    ["clingen", "ClinGen", ["clinGenHaplo", "clinGenTriplo", "clinGenGeneDisease", "clinGenCspec"]],
  ])("adds all curated %s entries as one track set", async (id, name, datasets) => {
    const { tracks } = await readLibraryCollection(id);
    expect(tracks.map(({ entry }) => entry.config.dataset)).toEqual(datasets);
    expect(libraryTrackSetTitle(tracks.map(({ id }) => id))).toBe(name);
  });

  it.each([
    ["hg38", "gencode-genes", ["v50", "v49", "v48", "v47", "v46", "v40", "v29"]],
    ["mm10", "gencode-genes-mm10", ["vM25"]],
  ] as const)(
    "offers Basic and Comprehensive GENCODE tracks grouped by release for %s",
    async (assembly, id, releases) => {
      const gencode = await readLibraryCollection(id);
      expect(gencode.grouping).toEqual(["Release"]);
      const collection = libraryCollections(assembly).find((item) => item.id === id);
      expect(collection?.group.name).toBe("Gene Annotations");
      const labelBy = collection?.groupedTrackLabel;
      expect(shortTrackLabels(gencode.grouping, labelBy)).toEqual({
        groupBy: "Release",
        labelBy: "Annotation set",
      });
      expect(shortTrackLabels([...gencode.grouping, "Source"], labelBy)).toBeUndefined();
      const byRelease = Map.groupBy(gencode.tracks, (track) => track.entry.metadata?.Release);
      expect([...byRelease.keys()]).toEqual(releases);
      for (const tracks of byRelease.values()) {
        expect(tracks.map(({ entry }) => entry.metadata?.["Annotation set"])).toEqual([
          "Basic",
          "Comprehensive",
        ]);
      }
    },
  );

  it("offers RepeatMasker with both sources alongside the other Repeat Annotations", async () => {
    const gaps = await readLibraryCollection("assembly-gaps");
    const repeats = await readLibraryCollection("ucsc-assembly-repeats");
    expect(gaps.tracks.map(({ entry }) => entry.config.dataset)).toEqual(["gap"]);
    expect(repeats.tracks.map(({ entry }) => entry.base.title)).toEqual([
      "Simple Repeats",
      "Segmental Duplications",
      "RepeatMasker",
    ]);
    const repeatMasker = repeats.tracks[2].entry;
    expect(repeatMasker).toMatchObject({ type: "repeatmasker", config: { view: "standard" } });
    const file = trackFile(repeatMasker);
    expect(file).toContain("hg38_ucsc_std_rmsk.bb");
    expect(file).toContain("hg38_rmsk.bb");
    expect(trackFile({ ...repeatMasker, config: { ...repeatMasker.config, view: "joined" } })).toBe(
      file,
    );
  });

  it("offers the two mm10 60-way scores as a set and the mouse H3K27ac signals as one track", async () => {
    const ids = ["cons60way", "encode4RegMarkH3k27ac-mm10"];
    expect(libraryCollections("mm10").filter(({ id }) => ids.includes(id))).toMatchObject([
      { name: "Layered ENCODE4 H3K27ac", group: { id: "regulation-epigenomics" }, trackCount: 1 },
      { name: "Conservation", group: { id: "evolutionary-conservation" }, trackCount: 2 },
    ]);
    expect(libraryCollections("hg38").some(({ id }) => ids.includes(id))).toBe(false);

    const conservation = await readLibraryCollection(ids[0]);
    expect(libraryTrackSetTitle(conservation.tracks.map(({ id }) => id))).toBe("Conservation");
    expect(conservation.tracks.map(({ entry }) => entry)).toMatchObject([
      {
        type: "bigwig",
        base: { title: "60-way phyloP Scores" },
        config: {
          url: "https://hgdownload.soe.ucsc.edu/goldenPath/mm10/phyloP60way/mm10.60way.phyloP60way.bw",
          signal: { assembly: "mm10" },
        },
      },
      {
        type: "bigwig",
        base: { title: "60-way phastCons Scores" },
        config: {
          url: "https://hgdownload.soe.ucsc.edu/goldenPath/mm10/phastCons60way/mm10.60way.phastCons.bw",
          signal: { assembly: "mm10" },
        },
      },
    ]);

    const layered = await readLibraryCollection(ids[1]);
    expect(libraryTrackSetTitle(layered.tracks.map(({ id }) => id))).toBeUndefined();
    const { url, signal } = bigWigModule.configSchema.parse(layered.tracks[0].entry.config);
    expect(signal?.assembly).toBe("mm10");
    if (!signal) throw new Error("The overlay needs its packaged signal configuration.");
    const sources = [{ ...signal.primary, url }, ...signal.overlays];
    expect(sources).toHaveLength(21);
    expect(
      sources.every(({ url }) => url.includes("/gbdb/mm10/encode4/regulation/organAve/")),
    ).toBe(true);
    expect(
      sources
        .filter(({ defaultSelected }) => defaultSelected)
        .map(({ url }) => url.split("/").at(-1)),
    ).toEqual(["brainH3K27ac.bw", "kidneyH3K27ac.bw", "liverH3K27ac.bw", "bloodH3K27acAll.bw"]);
  });

  it("offers Conservation as an hg38 set and Layered H3K27ac as one Library track", async () => {
    const ids = ["cons100way", "wgEncodeReg4MarkH3k27ac"];
    expect(libraryCollections("hg38").filter(({ id }) => ids.includes(id))).toMatchObject([
      { name: "Layered ENCODE4 H3K27ac", group: { id: "regulation-epigenomics" }, trackCount: 1 },
      { name: "Conservation", group: { id: "evolutionary-conservation" }, trackCount: 3 },
    ]);
    expect(libraryCollections("mm10").some(({ id }) => ids.includes(id))).toBe(false);
    const conservation = await readLibraryCollection(ids[0]);
    expect(conservation.tracks.map(({ id }) => id)).toEqual([
      "cons100way::phyloP100way",
      "cons100way::phastCons100way",
      "cons100way::phastConsElements100way",
    ]);
    const signals = conservation.tracks.slice(0, 2);
    expect(signals.map(({ entry }) => entry.config.defaultRange)).toEqual([
      { min: -0.5, max: 4 },
      { min: 0, max: 1 },
    ]);
    expect(libraryTrackSetTitle(conservation.tracks.map(({ id }) => id))).toBe("Conservation");
    const layered = await readLibraryCollection(ids[1]);
    expect(libraryTrackSetTitle(layered.tracks.map(({ id }) => id))).toBeUndefined();
    const { entry } = layered.tracks[0];
    const { url, signal } = bigWigModule.configSchema.parse(entry.config);
    if (!signal) throw new Error("The overlay needs its packaged signal configuration.");
    const sources = [{ ...signal.primary, url }, ...signal.overlays];
    expect(entry.type).toBe("bigwig");
    expect(signals.every(({ entry }) => entry.type === "bigwig")).toBe(true);
    expect(conservation.tracks[2].entry).toMatchObject({
      type: "ucsc-annotations",
      base: { title: "phastCons Conserved Elements", display: "dense", color: "#6e0a28" },
      config: {
        dataset: "phastConsElements100way",
        url: "https://users.wenglab.org/niship/phastConsElements100way.hg38.bb",
      },
    });
    expect(sources).toHaveLength(55);
    expect(new Set(sources.map(({ id }) => id)).size).toBe(55);
    expect(new Set(sources.map(({ label }) => label)).size).toBe(38);
    expect(
      sources
        .filter(({ defaultSelected }) => defaultSelected)
        .map(({ label, category }) => [label, category]),
    ).toEqual(
      ["Blood", "Brain", "Kidney", "Liver", "Muscle"].map((organ) => [
        organ,
        "Tissue and Primary Cell",
      ]),
    );
    expect(trackFile(entry)).toBe(
      trackFile({
        ...entry,
        config: { ...entry.config, signal: { ...signal, selectedSources: [] } },
      }),
    );
    expect(trackFile(entry)).not.toBe(
      trackFile({ type: "bigwig", config: { url: entry.config.url } }),
    );
    expect(urlTrackTypeSchema.safeParse("bigwig-signal").success).toBe(false);
    const previewTrack = {
      ...entry,
      type: "bigwig-signal",
      config: { assembly: "hg38", sources, selectedSources: [], defaultHeight: 50 },
    };
    const updated = { type: "bigwig", config: { url, signal: { ...signal, selectedSources: [] } } };
    expect(trackEntrySchema.parse(previewTrack)).toMatchObject(updated);
    const savedTracks = browserSnapshotSchema.shape.tracks.parse([
      { ...previewTrack, base: { ...entry.base, id: "overlay" }, source: "host" },
    ]);
    expect(bigWigModule.validate(savedTracks[0])).toMatchObject(updated);
    const urls = [
      "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/phyloP100way/hg38.phyloP100way.bw",
      "https://hgdownload.soe.ucsc.edu/goldenPath/hg38/phastCons100way/hg38.phastCons100way.bw",
      sources[0].url,
    ];
    for (const url of urls) {
      await expect(findLibraryOnlyTrack(new URL(url), "hg38")).resolves.toBeUndefined();
    }
  });

  it("offers exactly five predefined hg38 gnomAD sources under Population Variation", async () => {
    expect(libraryCollections("hg38").find(({ id }) => id === "gnomad")).toMatchObject({
      group: { id: "population-variation" },
      trackCount: 5,
    });
    expect(libraryCollections("mm10").some(({ id }) => id === "gnomad")).toBe(false);
    const { tracks } = await readLibraryCollection("gnomad");
    const ids = Object.keys(gnomadDatasetUrls);
    expect(tracks.map(({ id }) => id)).toEqual(ids.map((id) => `gnomad::${id}`));
    expect(
      tracks.map(({ entry }) => {
        const { dataset, url } = entry.config as { dataset: string; url: string };
        return { dataset, url };
      }),
    ).toEqual(Object.entries(gnomadDatasetUrls).map(([dataset, url]) => ({ dataset, url })));
    expect(tracks.every(({ entry }) => matchesWords(entry, ["gnomad", "bigbed"]))).toBe(true);
    expect(libraryTrackSetTitle(tracks.map(({ id }) => id))).toBe("gnomAD");
    expect(libraryTrackSetTitle(tracks.slice(1).map(({ id }) => id))).toBeUndefined();
  });

  it("routes predefined gnomAD URLs to the Library rather than the custom add flow", async () => {
    expect(urlTrackTypeSchema.safeParse("gnomad").success).toBe(false);
    const requests = Object.values(gnomadDatasetUrls).map((url) => ({
      url: `${url}?version=test`,
    }));
    await expect(
      checkTracksFromUrls(requests, {
        assembly: "hg38",
        findTrack: findLibraryOnlyTrack,
        signal: new AbortController().signal,
      }),
    ).resolves.toMatchObject({
      ok: false,
      failures: Object.keys(gnomadDatasetUrls).map((id) => ({
        code: "LIBRARY_TRACK",
        libraryTrack: {
          id: `gnomad::${id}`,
          href: "/collections/library/population-variation/gnomad",
        },
      })),
    });
  });

  it("offers HGNC as a standalone hg38 entry under Gene Annotations", async () => {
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

  it("adds both hg38 Problematic Regions tracks as a set through the Library", async () => {
    expect(libraryCollections("hg38").find(({ id }) => id === "problematic")).toMatchObject({
      group: { id: "repeats-genome-quality" },
      libraryOnly: true,
      trackCount: 2,
      addsAsTrackSet: true,
    });
    expect(libraryCollections("mm10").some(({ id }) => id === "problematic")).toBe(false);

    const { tracks } = await readLibraryCollection("problematic");
    expect(tracks.map(({ entry }) => entry.base.title)).toEqual([
      "ENCODE Blacklist V2",
      "GRC Exclusions",
    ]);
    expect(libraryTrackSetTitle(tracks.map(({ id }) => id))).toBe("Problematic Regions");
    expect(libraryTrackSetTitle([tracks[0].id])).toBeUndefined();

    const datasets = ["encBlacklist", "grcExclusions"];
    const requests = datasets.map((dataset) => ({
      url: `https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/${dataset}.bb`,
    }));
    expect(tracks.map(({ entry }) => entry.config)).toEqual(
      datasets.map((dataset, index) => ({ dataset, url: requests[index].url })),
    );
    const context = {
      assembly: "hg38",
      findTrack: findLibraryOnlyTrack,
      signal: new AbortController().signal,
    };
    const result = await checkTracksFromUrls(requests, context);
    const href = "/collections/library/repeats-genome-quality/problematic";
    expect(result).toMatchObject({
      ok: false,
      failures: [
        {
          index: 0,
          code: "LIBRARY_TRACK",
          libraryTrack: { id: "problematic::encBlacklist", href },
        },
        {
          index: 1,
          code: "LIBRARY_TRACK",
          libraryTrack: { id: "problematic::grcExclusions", href },
        },
      ],
    });

    const mirror = new URL(requests[0].url);
    mirror.hostname = "genome.ucsc.edu";
    mirror.search = "?download=1";
    await expect(findLibraryOnlyTrack(mirror, "hg38")).resolves.toMatchObject({
      id: "problematic::encBlacklist",
      href,
    });
    const otherAssembly = await checkTracksFromUrls([requests[0]], {
      ...context,
      assembly: "mm10",
    });
    expect(otherAssembly).toMatchObject({
      ok: false,
      failures: [{ libraryTrack: { assembly: "hg38" } }],
    });
    expect(otherAssembly).not.toMatchObject({
      error: expect.stringContaining("add_collection_tracks"),
    });

    const { tracks: dgv } = await readLibraryCollection("dgv-plus");
    const dgvUrl = dgv[0].entry.config.url;
    if (typeof dgvUrl !== "string") throw new Error("The DGV Library entry needs a URL.");
    await expect(findLibraryOnlyTrack(new URL(dgvUrl), "hg38")).resolves.toBeUndefined();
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

describe("Library search", () => {
  const search = (query: string) =>
    searchLibraryRoute(
      new Request(
        `http://localhost/api/library/search?${new URLSearchParams({ assembly: "hg38", query })}`,
      ),
    );

  it("finds tracks in every Library collection, with no account, listing them when a session could take them", async () => {
    const found = librarySearchSchema.parse(await (await search("MOHD_ER100001")).json());
    // One sample's four RNA tracks, out of MOHD RNA's 3,688.
    expect(found.collections).toEqual([{ id: "mohd-rna", matches: 4, tracks: expect.any(Array) }]);
    expect(found.collections[0].tracks?.map(({ entry }) => entry.base.title)).toContain(
      "RNA MOHD_ER100001 Signal file all reads, plus strand",
    );

    // More than a session holds are only counted.
    const many = librarySearchSchema.parse(await (await search("MOHD RNA plus")).json());
    const rna = many.collections.find(({ id }) => id === "mohd-rna");
    expect(rna?.matches).toBeGreaterThan(50);
    expect(rna?.tracks).toBeUndefined();
  });

  it("runs a few searches at once, refusing more, and stops one no one waits for", async () => {
    // Reads wait until released, so the searches overlap.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read = async (id: string) => {
      await held;
      return readLibraryCollection(id);
    };
    const search = createLibrarySearches({ read, max: 2 });
    const open = () => new AbortController().signal;
    const first = search("hg38", "dnase aggregate", open());
    const replaced = new AbortController();
    const second = search("hg38", "dnase aggregate", replaced.signal);
    await expect(search("hg38", "dnase aggregate", open())).rejects.toMatchObject({
      code: "BUSY",
    });

    // A replaced search gives up its place at once, while the files are still being read.
    replaced.abort();
    expect(await second).toBeUndefined();
    const third = search("hg38", "dnase aggregate", open());
    await expect(search("hg38", "dnase aggregate", open())).rejects.toMatchObject({
      code: "BUSY",
    });
    release();
    expect((await first)?.collections.map(({ id }) => id)).toContain("encode-aggregate-signals");
    expect(await third).toBeDefined();
    // Ended searches make room for the next.
    expect(await search("hg38", "dnase aggregate", open())).toBeDefined();
  });

  it("refuses an empty search", async () => {
    const response = await search("  ");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "INVALID_INPUT" });
  });
});
