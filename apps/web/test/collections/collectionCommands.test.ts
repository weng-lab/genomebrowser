import { describe, expect, it, vi } from "vitest";
import { runAccountCommand } from "../../platform/commands";
import { createStores } from "../../features/browser/assemblies";
import { maxSessionTracks } from "../../features/browser/limits";
import type { CollectionsAccountApp } from "../../features/collections/commands";
import { addCollectionTracks } from "../../features/collections/commands/addCollectionTracks";
import { findCollectionTracks } from "../../features/collections/commands/findCollectionTracks";
import { getCollectionTracks } from "../../features/collections/commands/getCollectionTracks";
import { listCollections } from "../../features/collections/commands/listCollections";
import {
  libraryCollections,
  readLibraryCollection,
  type LibraryContents,
} from "../../features/collections/library";
import type { Collection, TrackEntry } from "../../features/collections/schema";
import { runServerStateCommand } from "../../features/mcp/server/stateCommands";
import type { SavedSession } from "../../features/sessions/schema";
import type { SessionService } from "../../features/sessions/server/service";
import { sessionSnapshotSchema, type SessionSnapshot } from "../../features/sessions/snapshot.ts";
import { snapshot } from "../../features/sessions/storeSnapshot";

type SessionMutation = ReturnType<Parameters<SessionService["mutate"]>[1]>;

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
  { builtIn = null, assembly = "hg38" }: Partial<Pick<Collection, "builtIn" | "assembly">> = {},
): Collection {
  return {
    id: crypto.randomUUID(),
    assembly,
    name,
    builtIn,
    tracks: tracks.map((each) => ({ id: crypto.randomUUID(), entry: each })),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const customTracks = collection("My custom tracks", [entry("Saved signal")], {
  builtIn: "customTracks",
});
const defaultTracks = collection("Default tracks", [], { builtIn: "defaultTracks" });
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
  // The server lists the user's collections oldest first; the built-in ones were made first.
  mine = [defaultTracks, customTracks, liverWork],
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
    // Changes are tested on the real store, in collectionWriteCommands.test.ts.
    sessionTracks: notReached,
    createCollection: notReached,
    renameCollection: notReached,
    addTracks: notReached,
    moveTracks: notReached,
    deleteCollection: notReached,
    removeTracks: notReached,
    trash: notReached,
    restore: notReached,
  } satisfies CollectionsAccountApp;
}

function notReached(): never {
  throw new Error("Not reached");
}

const find = (params: object, target = app()) =>
  runAccountCommand(findCollectionTracks, target, params, signal);

describe("list_collections", () => {
  it("lists the user's collections, the built-in ones last, then the assembly's Library collections in the tree's order", async () => {
    const result = await runAccountCommand(listCollections, app(), {}, signal);
    if (!result.ok) throw new Error(result.error);
    const { assembly, collections } = result.value as {
      assembly: string;
      collections: { id: string; source: string }[];
    };
    expect(assembly).toBe("hg38");
    expect(collections.slice(0, 3)).toEqual([
      { id: liverWork.id, name: "Liver work", source: "mine", trackCount: 3 },
      {
        id: customTracks.id,
        name: "My custom tracks",
        source: "mine",
        trackCount: 1,
        builtIn: "customTracks",
      },
      {
        id: defaultTracks.id,
        name: "Default tracks",
        source: "mine",
        trackCount: 0,
        builtIn: "defaultTracks",
      },
    ]);
    const library = libraryCollections("hg38");
    expect(collections.slice(3)).toEqual(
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
      group: "SCREEN",
      name: "Liver",
    });
  });

  it("lists the user's mouse collections before the mm10 Library", async () => {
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
        collections: [
          { id: mouse.id, name: "Mouse signals", source: "mine", trackCount: 1 },
          {
            id: "gencode-genes-mm10",
            name: "GENCODE",
            source: "library",
            trackCount: 2,
            group: "Gene Annotations",
            description:
              "GENCODE Basic and Comprehensive gene annotations for mouse release vM25 (mm10).",
          },
          {
            id: "encode4RegMarkH3k27ac-mm10",
            name: "Layered ENCODE4 H3K27ac",
            source: "library",
            trackCount: 1,
            group: "Regulation and Epigenomics",
            description:
              "Organ-averaged H3K27ac ChIP-seq enrichment from UCSC ENCODE4 Regulation for mm10.",
          },
          {
            id: "cons60way",
            name: "Conservation",
            source: "library",
            trackCount: 2,
            group: "Evolutionary Conservation",
            description:
              "Basewise phyloP and phastCons scores from the mm10 60-way vertebrate alignment.",
          },
        ],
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
    const result = await find(
      { collectionId: "gencode-genes", query: "v40 comprehensive" },
      target,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        total: 1,
        tracks: [
          expect.objectContaining({
            id: "gencode-genes::gencode-40-comprehensive",
            collectionId: "gencode-genes",
            collection: "GENCODE",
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

describe("finding copies of one file", () => {
  /** A track of `file`'s URL under another title. */
  const copy = (title: string, file: string): TrackEntry => ({
    ...entry(title),
    config: { url: entry(file).config.url },
  });

  it("lists each track's file URLs, and with sameFile only copies of one file, side by side", async () => {
    const work = collection("Copies", [
      entry("Liver H3K27ac"),
      entry("Liver CTCF"),
      copy("H3K27ac again", "Liver H3K27ac"),
      copy("CTCF renamed", "Liver CTCF"),
      // Same URL as a bigWig but another type: another file.
      { ...copy("Read as bigBed", "Liver H3K27ac"), type: "bigbed" },
    ]);
    const target = app({ mine: [work] });
    const url = (title: string) => entry(title).config.url;

    expect(await find({ collectionId: work.id, query: "liver ctcf" }, target)).toMatchObject({
      value: { tracks: [{ title: "Liver CTCF", urls: { url: url("Liver CTCF") } }] },
    });
    const result = await find({ collectionId: work.id, sameFile: true }, target);
    expect(result).toMatchObject({ ok: true, value: { total: 4 } });
    if (!result.ok) throw new Error(result.error);
    const { tracks } = result.value as {
      tracks: { title: string; urls: object; sameFileGroup: number }[];
    };
    expect(
      tracks.map(({ title, urls, sameFileGroup }) => ({ title, urls, sameFileGroup })),
    ).toEqual([
      { title: "Liver H3K27ac", urls: { url: url("Liver H3K27ac") }, sameFileGroup: 1 },
      { title: "H3K27ac again", urls: { url: url("Liver H3K27ac") }, sameFileGroup: 1 },
      { title: "Liver CTCF", urls: { url: url("Liver CTCF") }, sameFileGroup: 2 },
      { title: "CTCF renamed", urls: { url: url("Liver CTCF") }, sameFileGroup: 2 },
    ]);
    // Without sameFile, no track has a group.
    const all = await find({ collectionId: work.id }, target);
    expect(JSON.stringify(all)).not.toContain("sameFileGroup");
  });

  it("finds a copy of a Library track in the user's collections across every collection", async () => {
    const saved = collection("Saved", [copy("My liver DNase", "Liver DNase-seq")]);
    const result = await find({ sameFile: true }, app({ mine: [saved] }));
    expect(result).toMatchObject({
      ok: true,
      value: {
        total: 2,
        tracks: [
          { id: saved.tracks[0].id, title: "My liver DNase", sameFileGroup: 1 },
          { id: "encode-liver::only", title: "Liver DNase-seq", sameFileGroup: 1 },
        ],
      },
    });
  });
});

describe("get_collection_tracks", () => {
  it("returns every setting of the user's and Library tracks, in the order given", async () => {
    const target = app();
    const [h3k27ac] = liverWork.tracks;
    const result = await runAccountCommand(
      getCollectionTracks,
      target,
      { trackIds: ["encode-liver::only", h3k27ac.id] },
      signal,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        tracks: [
          {
            id: "encode-liver::only",
            collectionId: "encode-liver",
            collection: "Liver",
            library: true,
            title: "Liver DNase-seq",
            type: "bigwig",
            display: "full",
            height: 50,
            color: "#06da93",
            urls: { url: entry("Liver DNase-seq").config.url },
            config: { url: entry("Liver DNase-seq").config.url },
            metadata: { Tissue: "Liver", Assay: "DNase-seq" },
          },
          {
            id: h3k27ac.id,
            collectionId: liverWork.id,
            collection: "Liver work",
            library: false,
            title: "Liver H3K27ac",
            type: "bigwig",
            display: "full",
            height: 50,
            color: "#06da93",
            urls: { url: h3k27ac.entry.config.url },
            config: h3k27ac.entry.config,
            metadata: { Assay: "ChIP-seq", Target: "H3K27ac", Replicate: 1 },
          },
        ],
      },
    });
    expect(
      await runAccountCommand(
        getCollectionTracks,
        target,
        { trackIds: [h3k27ac.id, "encode-liver::missing"] },
        signal,
      ),
    ).toMatchObject({ ok: false, code: "TRACK_NOT_FOUND" });
  });

  it("lists the URLs of the files a track shows, wherever its settings keep them", async () => {
    const methylC: TrackEntry = {
      type: "methylc",
      base: { title: "Methylation", display: "full", height: 50, color: "#06da93" },
      config: {
        channels: {
          cpgPlus: { url: "https://data.example.test/cpg-plus.bw" },
          coverage: { url: "https://data.example.test/coverage.bw" },
        },
        label: "not a file",
      },
    };
    // A file and its index: only the file it shows counts, as it does for sameFile.
    const bam: TrackEntry = {
      type: "bam",
      base: { title: "Reads", display: "full", height: 50, color: "#06da93" },
      config: {
        url: "https://data.example.test/reads.bam",
        indexUrl: "https://data.example.test/reads.bai",
      },
    };
    const layered: TrackEntry = {
      type: "bigwig",
      base: { title: "Organs", display: "full", height: 50, color: "#06da93" },
      config: {
        url: "https://data.example.test/blood.bw",
        signal: { overlays: [{ id: "brain", url: "https://data.example.test/brain.bw" }] },
      },
    };
    const work = collection("Methylation", [methylC, bam, layered]);
    const result = await runAccountCommand(
      getCollectionTracks,
      app({ mine: [work] }),
      { trackIds: work.tracks.map(({ id }) => id) },
      signal,
    );
    if (!result.ok) throw new Error(result.error);
    const { tracks } = result.value as { tracks: { urls: object }[] };
    expect(tracks.map(({ urls }) => urls)).toEqual([
      {
        "channels.cpgPlus.url": "https://data.example.test/cpg-plus.bw",
        "channels.coverage.url": "https://data.example.test/coverage.bw",
      },
      { url: "https://data.example.test/reads.bam" },
      {
        url: "https://data.example.test/blood.bw",
        "signal.overlays.0.url": "https://data.example.test/brain.bw",
      },
    ]);
  });
});

describe("add_collection_tracks", () => {
  const starting = () => snapshot(createStores("hg38")!);
  const startingTitles = ["Coordinates", "GENCODE 50 basic", "Human cCREs"];

  /**
   * The session service as the server's, for one session: a write saves only a snapshot the
   * session schema accepts, as the database does, after `conflicts` failed attempts that rerun it.
   */
  function sessions(start: SessionSnapshot, { conflicts = 0 } = {}) {
    let saved = { name: "Session", snapshot: start, revision: 1 } as SavedSession;
    let attempts = 0;
    const service = {
      load: async () => saved,
      async mutate(_id: string, apply: (current: SavedSession) => SessionMutation) {
        for (;;) {
          const result = apply(saved);
          if (!result.ok) return result;
          if (attempts++ < conflicts) continue;
          saved = {
            ...saved,
            snapshot: sessionSnapshotSchema.parse(result.snapshot),
            revision: saved.revision + 1,
          };
          return { ok: true, session: saved, value: result.value };
        }
      },
    } as unknown as SessionService;
    return { service, saved: () => saved.snapshot };
  }

  const add = (
    trackIds: string[],
    { target = app({ readLibrary: readLibraryCollection }), session = sessions(starting()) } = {},
  ) =>
    runServerStateCommand(
      session.service,
      crypto.randomUUID(),
      addCollectionTracks,
      { trackIds },
      signal,
      async () => target,
    );

  it("adds the user's and Library tracks to the saved session, with no tab, skipping files it shows", async () => {
    const session = sessions(starting());
    const [liverSignal] = liverWork.tracks;

    // The session starts with GENCODE 50 basic, the Library's file.
    const result = await add(
      [
        liverSignal.id,
        "gencode-genes::gencode-50-basic",
        "gencode-genes::gencode-40-comprehensive",
      ],
      { session },
    );

    expect(result).toEqual({
      ok: true,
      value: {
        added: [
          { id: expect.any(String), title: "Liver H3K27ac", type: "bigwig" },
          { id: expect.any(String), title: "GENCODE 40 comprehensive", type: "gene" },
        ],
        skipped: [
          { id: "gencode-genes::gencode-50-basic", title: "GENCODE 50 basic", type: "gene" },
        ],
      },
    });
    if (!result.ok) throw new Error(result.error);
    const [signalId, genesId] = (result.value as { added: { id: string }[] }).added.map(
      ({ id }) => id,
    );
    expect(session.saved().tracks.slice(startingTitles.length)).toEqual([
      { ...liverSignal.entry, base: { ...liverSignal.entry.base, id: signalId }, source: "user" },
      expect.objectContaining({
        type: "gene",
        base: expect.objectContaining({ id: genesId, title: "GENCODE 40 comprehensive" }),
        // Library tracks keep their data source fixed, as they do when the user adds them.
        source: "host",
      }),
    ]);
  });

  it("adds nothing when an ID names no track of the session's assembly", async () => {
    const session = sessions(starting());
    const unknown = crypto.randomUUID();

    expect(
      await add(["gencode-genes::gencode-40-comprehensive", unknown, "nowhere::track"], {
        session,
      }),
    ).toEqual({
      ok: false,
      code: "TRACK_NOT_FOUND",
      error: `No hg38 collection track has the ID ${unknown} and nowhere::track. Use IDs from find_collection_tracks.`,
    });
    expect(session.saved().tracks.map(({ base }) => base.title)).toEqual(startingTitles);
  });

  it("groups every track of NCBI RefSeq in a track set of its own, joining a member the session shows, beside other tracks", async () => {
    const session = sessions(starting());

    // One track goes in on its own.
    await add(["ncbi-refseq::curated"], { session });
    expect(session.saved().trackSets ?? []).toEqual([]);

    // The whole collection groups the new track with the one the session shows, while the MANE
    // track added with them stays on its own.
    const result = await add(
      ["ncbi-refseq::all", "mane::select-plus-clinical", "ncbi-refseq::curated"],
      { session },
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        added: [{ title: "RefSeq All" }, { title: expect.stringContaining("MANE") }],
        skipped: [{ id: "ncbi-refseq::curated", title: "RefSeq Curated" }],
      },
    });
    const { tracks, trackSets } = session.saved();
    const id = (title: string) => tracks.find(({ base }) => base.title === title)!.base.id;
    expect(trackSets).toEqual([
      {
        id: expect.any(String),
        title: "NCBI RefSeq",
        trackIds: [id("RefSeq Curated"), id("RefSeq All")],
        visible: true,
      },
    ]);
    // A set's tracks sit together, as the browser shows them.
    const titles = tracks.map(({ base }) => base.title);
    expect(titles.indexOf("RefSeq All")).toBe(titles.indexOf("RefSeq Curated") + 1);
  });

  it("adds every track of a call, though two show one file, and skips both once it's shown", async () => {
    const [liverSignal] = liverWork.tracks;
    const copy = { id: crypto.randomUUID(), entry: liverSignal.entry };
    const target = app({ mine: [{ ...liverWork, tracks: [...liverWork.tracks, copy] }] });
    const session = sessions(starting());
    const described = { title: "Liver H3K27ac", type: "bigwig" };

    expect(await add([liverSignal.id, copy.id], { target, session })).toEqual({
      ok: true,
      value: {
        added: [
          { id: expect.any(String), ...described },
          { id: expect.any(String), ...described },
        ],
        skipped: [],
      },
    });
    expect(await add([liverSignal.id, copy.id], { target, session })).toEqual({
      ok: true,
      value: {
        added: [],
        skipped: [
          { id: liverSignal.id, ...described },
          { id: copy.id, ...described },
        ],
      },
    });
  });

  it("adds nothing when the session has no room for every track", async () => {
    const full = starting();
    const [ruler] = full.tracks;
    // Leave room for one more track.
    full.tracks.push(
      ...Array.from({ length: maxSessionTracks - full.tracks.length - 1 }, (_, index) => ({
        ...ruler,
        base: { ...ruler.base, id: `ruler-${index}` },
      })),
    );
    const session = sessions(full);
    const ids = liverWork.tracks.slice(0, 2).map(({ id }) => id);

    expect(await add(ids, { session })).toEqual({
      ok: false,
      code: "TRACK_LIMIT",
      error: `A session holds at most ${maxSessionTracks} tracks. This one has ${maxSessionTracks - 1}, which leaves room for 1, not 2. No tracks were added.`,
    });
    expect(session.saved().tracks).toHaveLength(maxSessionTracks - 1);
  });

  it("reads the collections once, however many times a write is retried on a newer session", async () => {
    const target = app();
    const session = sessions(starting(), { conflicts: 2 });

    const result = await add([liverWork.tracks[0].id], { target, session });

    expect(result).toMatchObject({ ok: true, value: { added: [{ title: "Liver H3K27ac" }] } });
    expect(target.collections).toHaveBeenCalledTimes(1);
    expect(session.saved().tracks.map(({ base }) => base.title)).toEqual([
      ...startingTitles,
      "Liver H3K27ac",
    ]);
  });
});
