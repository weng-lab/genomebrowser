import { z } from "zod";
import { trackEntrySchema, type TrackEntry } from "./schema";

/**
 * A curated collection in the track collection format, with every entry complete as a saved
 * track is, so a session can take it on the server. A test checks each against the track modules.
 */
const libraryCollectionSchema = z.object({
  version: z.literal(1),
  assembly: z.string().min(1),
  id: z.string().regex(/^[^:]+$/),
  label: z.string().min(1),
  description: z.string().min(1).optional(),
  tracks: z.array(
    trackEntrySchema.extend({
      base: trackEntrySchema.shape.base.extend({ id: z.string().regex(/^[^:]+$/) }),
    }),
  ),
});

/** A heading the tree lists Library collections under, such as a data source. */
export type LibraryGroup = { id: string; name: string };

/** A Library collection as the index lists it, before its tracks load. */
export type LibraryCollection = {
  id: string;
  assembly: string;
  name: string;
  description?: string;
  /** How many tracks its file holds. */
  trackCount: number;
  /** When set, adding the entire collection groups its tracks in the browser. */
  trackSetId?: string;
  group: LibraryGroup;
};

type IndexEntry = Omit<LibraryCollection, "group"> & {
  /** Its file, which the bundler keeps out of the page's code until asked for. */
  load: () => Promise<{ default: unknown }>;
};

/**
 * The Library's groups, in the order the tree lists them, and their collections, with what the
 * page shows before a collection's tracks load. Library files are large, so each loads on its own
 * when needed. Groups are only for display: track IDs don't name them, so collections can move
 * between groups. Collection IDs are permanent, since copies record them in their origin. Add a
 * file here; a test checks each entry against its file.
 */
const libraryIndex: (LibraryGroup & { collections: IndexEntry[] })[] = [
  {
    id: "encode",
    name: "ENCODE",
    collections: [
      {
        id: "encode-aggregate-signals",
        assembly: "hg38",
        name: "Aggregate signals",
        description: "DNase, ATAC, and ChIP-seq signals aggregated over all ENCODE biosamples.",
        trackCount: 5,
        load: () => import("./library/encode-aggregate-signals.json"),
      },
    ],
  },
  {
    id: "gencode",
    name: "GENCODE",
    collections: [
      {
        id: "gencode-genes",
        assembly: "hg38",
        name: "Gene annotations",
        description:
          "GENCODE gene annotations: release 50's basic set and release 40's comprehensive set.",
        trackCount: 2,
        load: () => import("./library/gencode-genes.json"),
      },
    ],
  },
  {
    id: "ucsc",
    name: "UCSC",
    collections: [
      {
        id: "mane",
        assembly: "hg38",
        name: "MANE",
        description:
          "Matched RefSeq and Ensembl transcripts from the MANE Select and Plus Clinical sets.",
        trackCount: 1,
        load: () => import("./library/mane.json"),
      },
      {
        id: "ncbi-refseq",
        assembly: "hg38",
        name: "NCBI RefSeq",
        description: "RefSeq Curated and RefSeq All gene annotations from UCSC.",
        trackCount: 2,
        trackSetId: "refSeqComposite",
        load: () => import("./library/ncbi-refseq.json"),
      },
    ],
  },
  {
    id: "screen",
    name: "SCREEN",
    collections: [
      {
        id: "ccres",
        assembly: "hg38",
        name: "cCREs",
        description:
          "SCREEN's registry of candidate cis-regulatory elements (cCREs), from all ENCODE biosamples.",
        trackCount: 1,
        load: () => import("./library/ccres.json"),
      },
    ],
  },
];

/** A track of a Library collection, named by its qualified track ID. */
export type LibraryTrack = { id: string; collectionId: string; entry: TrackEntry };

/** A Library track's qualified track ID: its collection's ID and its own, joined by `::`. */
const libraryTrackId = (collectionId: string, entryId: string) => `${collectionId}::${entryId}`;

/** The Library's groups that have collections for an assembly, each with those collections. */
export function libraryGroups(assembly: string): (LibraryGroup & {
  collections: LibraryCollection[];
})[] {
  return libraryIndex.flatMap(({ collections, ...group }) => {
    const shown = collections
      .filter((collection) => collection.assembly === assembly)
      .map(({ load: _load, ...collection }) => ({ ...collection, group }));
    return shown.length > 0 ? [{ ...group, collections: shown }] : [];
  });
}

/** The Library's collections, for an assembly or every one, in the order the tree lists them. */
export function libraryCollections(assembly?: string): LibraryCollection[] {
  return libraryIndex.flatMap(({ collections, ...group }) =>
    collections
      .filter((collection) => assembly === undefined || collection.assembly === assembly)
      .map(({ load: _load, ...collection }) => ({ ...collection, group })),
  );
}

/** A Library collection's file as it is stored. Rejects for an ID the index doesn't list. */
export async function loadLibraryFile(id: string): Promise<unknown> {
  const entry = libraryIndex
    .flatMap(({ collections }) => collections)
    .find((each) => each.id === id);
  if (!entry) throw new Error(`No Library collection has the ID ${id}`);
  return (await entry.load()).default;
}

/** A Library collection's tracks, loading its file. Rejects when the file can't load. */
export async function readLibraryCollection(id: string): Promise<LibraryTrack[]> {
  const { tracks } = libraryCollectionSchema.parse(await loadLibraryFile(id));
  return tracks.map(({ base: { id: entryId, ...base }, ...entry }) => ({
    id: libraryTrackId(id, entryId),
    collectionId: id,
    entry: { ...entry, base },
  }));
}

/** Library collections `findLibraryTracks` has read, by ID, so the server parses each file once. */
const readCollections = new Map<string, Promise<LibraryTrack[]>>();

function readOnce(id: string) {
  let read = readCollections.get(id);
  if (!read) {
    read = readLibraryCollection(id);
    readCollections.set(id, read);
    // Forgotten on failure, so the next lookup tries again.
    void read.catch(() => readCollections.delete(id));
  }
  return read;
}

/**
 * The Library tracks that qualified track IDs name, with their collection's assembly, reading
 * each collection named once and keeping it for later lookups. IDs that name no Library track are
 * left out.
 */
export async function findLibraryTracks(
  ids: readonly string[],
): Promise<Map<string, LibraryTrack & { assembly: string }>> {
  const wanted = new Set(ids);
  const named = new Set(ids.map((id) => id.split("::")[0]));
  const collections = libraryCollections().filter(({ id }) => named.has(id));
  const found = new Map<string, LibraryTrack & { assembly: string }>();
  for (const { id, assembly } of collections) {
    for (const track of await readOnce(id)) {
      if (wanted.has(track.id)) found.set(track.id, { ...track, assembly });
    }
  }
  return found;
}
