import { describe, expect, it, vi } from "vitest";
import { runAccountCommand } from "../platform/commands";
import type { CollectionsAccountApp } from "../features/collections/commands";
import { findCollectionTracks } from "../features/collections/commands/findCollectionTracks";
import { listCollections } from "../features/collections/commands/listCollections";
import {
  libraryCollections,
  readLibraryCollection,
  type LibraryContents,
} from "../features/collections/library";
import type { Collection, TrackEntry } from "../features/collections/schema";

// The commands run as the MCP endpoint runs them; the user's collections and the Library's files
// are what the server would read for the session's assembly.

const signal = new AbortController().signal;

function entry(title: string, metadata: TrackEntry["metadata"] = {}): TrackEntry {
  return {
    type: "bigwig",
    base: { title, display: "full", height: 50, color: "#06da93" },
    config: { url: `https://data.example.test/${encodeURIComponent(title)}.bigWig` },
    metadata,
  };
}

function collection(
  name: string,
  tracks: TrackEntry[],
  { isDefault = false, assembly = "hg38" } = {},
): Collection {
  return {
    id: crypto.randomUUID(),
    assembly,
    name,
    isDefault,
    tracks: tracks.map((each) => ({ id: crypto.randomUUID(), entry: each })),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const defaultCollection = collection("Default collection", [entry("Saved signal")], {
  isDefault: true,
});
const liverWork = collection("Liver work", [
  entry("Liver H3K27ac", { Assay: "ChIP-seq", Target: "H3K27ac", Replicate: 1 }),
  entry("Liver CTCF", { Assay: "ChIP-seq", Target: "CTCF", Replicate: 2 }),
  entry("Liver DNase", { Assay: "DNase-seq" }),
]);

/** Library files for tests: one track per collection, unless a test gives a collection's own. */
function libraryFiles(own: Record<string, LibraryContents> = {}) {
  return vi.fn<CollectionsAccountApp["readLibrary"]>(async (id) => {
    if (own[id]) return own[id];
    const { name } = libraryCollections().find((each) => each.id === id)!;
    return {
      tracks: [
        {
          id: `${id}::only`,
          collectionId: id,
          entry: entry(`${name} DNase-seq`, { Tissue: name, Assay: "DNase-seq" }),
        },
      ],
      grouping: [],
    };
  });
}

function app({
  assembly = "hg38",
  // The server lists the user's collections oldest first; this default was made first.
  mine = [defaultCollection, liverWork],
  readLibrary = libraryFiles(),
}: {
  assembly?: string;
  mine?: Collection[];
  readLibrary?: CollectionsAccountApp["readLibrary"];
} = {}) {
  return {
    assembly,
    collections: vi.fn<CollectionsAccountApp["collections"]>(async () => mine),
    readLibrary,
  } satisfies CollectionsAccountApp;
}

const find = (params: object, target = app()) =>
  runAccountCommand(findCollectionTracks, target, params, signal);

describe("list_collections", () => {
  it("lists the user's collections, the default last, then the assembly's Library collections in the tree's order", async () => {
    const result = await runAccountCommand(listCollections, app(), {}, signal);
    if (!result.ok) throw new Error(result.error);
    const { assembly, collections } = result.value as {
      assembly: string;
      collections: { id: string; source: string }[];
    };
    expect(assembly).toBe("hg38");
    expect(collections.slice(0, 2)).toEqual([
      { id: liverWork.id, name: "Liver work", source: "mine", trackCount: 3 },
      {
        id: defaultCollection.id,
        name: "Default collection",
        source: "mine",
        trackCount: 1,
        isDefault: true,
      },
    ]);
    const library = libraryCollections("hg38");
    expect(collections.slice(2)).toEqual(
      library.map(({ id, name, description, trackCount, group }) => ({
        id,
        name,
        source: "library",
        trackCount,
        group: group.name,
        ...(description && { description }),
      })),
    );
    expect(collections.find(({ id }) => id === "encode-liver")).toMatchObject({
      group: "ENCODE",
      name: "Liver",
    });
  });

  it("lists only the user's collections for an assembly the Library has nothing for", async () => {
    const mouse = collection("Mouse signals", [entry("Cortex")], { assembly: "mm10" });
    const result = await runAccountCommand(
      listCollections,
      app({ assembly: "mm10", mine: [mouse] }),
      {},
      signal,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        assembly: "mm10",
        collections: [{ id: mouse.id, name: "Mouse signals", source: "mine", trackCount: 1 }],
      },
    });
  });
});

describe("find_collection_tracks", () => {
  it("looks through every collection of the assembly, the user's first, when none is named", async () => {
    const target = app();
    const result = await find({ query: "dnase liver" }, target);
    expect(result).toMatchObject({
      ok: true,
      value: {
        total: 2,
        tracks: [
          {
            id: liverWork.tracks[2].id,
            collectionId: liverWork.id,
            collection: "Liver work",
            title: "Liver DNase",
            type: "bigwig",
            metadata: { Assay: "DNase-seq" },
          },
          {
            id: "encode-liver::only",
            collectionId: "encode-liver",
            collection: "Liver",
            title: "Liver DNase-seq",
          },
        ],
      },
    });
    // Every Library collection of the assembly was read.
    expect(target.readLibrary).toHaveBeenCalledTimes(libraryCollections("hg38").length);
  });

  it("narrows to one collection, and matches metadata fields and text values ignoring case", async () => {
    const target = app();
    const result = await find(
      { collectionId: liverWork.id, metadata: { assay: "chip-SEQ", Replicate: 2 } },
      target,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { total: 1, tracks: [{ title: "Liver CTCF" }] },
    });
    expect(target.readLibrary).not.toHaveBeenCalled();
    // A number matches only the same number.
    expect(await find({ collectionId: liverWork.id, metadata: { Replicate: "2" } })).toMatchObject({
      ok: true,
      value: { total: 0, tracks: [], fields: [] },
    });
  });

  it("reads only a named Library collection, from its real file", async () => {
    const target = app({
      readLibrary: vi.fn<CollectionsAccountApp["readLibrary"]>(readLibraryCollection),
    });
    const result = await find({ collectionId: "gencode-genes", query: "comprehensive" }, target);
    expect(result).toEqual({
      ok: true,
      value: {
        total: 1,
        tracks: [
          expect.objectContaining({
            id: "gencode-genes::gencode-40-comprehensive",
            collectionId: "gencode-genes",
            collection: "Gene annotations",
            title: "GENCODE 40 comprehensive",
            type: "gene",
          }),
        ],
        fields: expect.any(Array),
      },
    });
    expect(target.collections).not.toHaveBeenCalled();
    expect(target.readLibrary).toHaveBeenCalledExactlyOnceWith("gencode-genes");
  });

  it("pages through the matches, and summarizes the fields of every match", async () => {
    // 30 samples: Sample ID has too many values to list; Status has few.
    const samples = collection(
      "Samples",
      Array.from({ length: 30 }, (_, index) =>
        entry(`Sample ${index + 1}`, {
          "Sample ID": `S${index + 1}`,
          Status: index < 20 ? "Case" : "Control",
          ...(index % 2 === 0 && { Replicate: 1 }),
        }),
      ),
    );
    const target = app({ mine: [samples] });
    const result = await find({ collectionId: samples.id, limit: 5, offset: 25 }, target);
    expect(result).toEqual({
      ok: true,
      value: {
        total: 30,
        tracks: [26, 27, 28, 29, 30].map((number) =>
          expect.objectContaining({ title: `Sample ${number}` }),
        ),
        fields: [
          { name: "Sample ID", tracks: 30, distinctValues: 30 },
          {
            name: "Status",
            tracks: 30,
            distinctValues: 2,
            values: [
              { value: "Case", tracks: 20 },
              { value: "Control", tracks: 10 },
            ],
          },
          { name: "Replicate", tracks: 15, distinctValues: 1, values: [{ value: 1, tracks: 15 }] },
        ],
      },
    });
    // 25 matches unless asked otherwise.
    const first = await find({ collectionId: samples.id }, target);
    expect(first.ok && (first.value as { tracks: unknown[] }).tracks).toHaveLength(25);
  });

  it("refuses a collection the assembly doesn't have, the Library's for another assembly included", async () => {
    const mouse = app({ assembly: "mm10", mine: [] });
    for (const [collectionId, target] of [
      [crypto.randomUUID(), app()],
      ["gencode-genes", mouse],
    ] as const) {
      expect(await find({ collectionId }, target)).toEqual({
        ok: false,
        code: "NOT_FOUND",
        error: `No ${target.assembly} collection has the ID ${collectionId}. Use an ID from list_collections.`,
      });
    }
    expect(mouse.readLibrary).not.toHaveBeenCalled();
  });

  it("refuses a limit past 100", async () => {
    expect(await find({ limit: 101 })).toMatchObject({ ok: false, code: "INVALID_PARAMS" });
  });
});
