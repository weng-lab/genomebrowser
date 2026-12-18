import { z } from "zod";
import { trackEntrySchema, type TrackEntry } from "./schema";
import { collections as encodeCollections } from "./library/encode/index";
import { collections as mohdCollections } from "./library/mohd/index";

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
  grouping: z.array(z.string().min(1)).optional(),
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
  /**
   * Temporary, until collections can describe track sets (#583, which waits on #584): adding every
   * track of the collection at once groups them in a track set named after it.
   */
  addsAsTrackSet?: true;
  group?: LibraryGroup;
};

type LibraryItem = LibraryCollection | (LibraryGroup & { collections: LibraryCollection[] });

type IndexEntry = Omit<LibraryCollection, "group"> & {
  /** Its file, which the bundler keeps out of the page's code until asked for. */
  load: () => Promise<{ default: unknown }>;
};

/**
 * The Library's groups and top-level collections, in the order the tree lists them, with what the
 * page shows before a collection's tracks load. Library files are large, so each loads on its own
 * when needed. Groups are only for display: track IDs don't name them, so collections can move
 * between groups. Keep collection IDs stable: the Collections page's URLs name them. Add a file
 * here; a test checks each entry against its file. Generated collections, in a folder per source,
 * come with their own index, which their script writes.
 */
const libraryIndex: (IndexEntry | (LibraryGroup & { collections: IndexEntry[] }))[] = [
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
      ...encodeCollections,
    ],
  },
  {
    id: "gene-annotations",
    name: "Gene Annotations",
    collections: [
      {
        id: "gencode-genes",
        assembly: "hg38",
        name: "GENCODE",
        description:
          "Human GENCODE basic and comprehensive gene annotations for hg38, releases 29, 40, and 46–50.",
        trackCount: 14,
        load: () => import("./library/gencode-genes.json"),
      },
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
        addsAsTrackSet: true,
        load: () => import("./library/ncbi-refseq.json"),
      },
      {
        id: "hgnc",
        assembly: "hg38",
        name: "HGNC",
        description: "HUGO Gene Nomenclature annotations and database identifiers for human genes.",
        trackCount: 1,
        load: () => import("./library/hgnc.json"),
      },
    ],
  },
  { id: "mohd", name: "MOHD", collections: mohdCollections },
  {
    id: "variants-and-associations",
    name: "Variants and Associations",
    collections: [
      {
        id: "dgv-plus",
        assembly: "hg38",
        name: "DGV Structural Variation",
        description:
          "Merged regions, supporting variants, and Gold Standard variants from the Database of Genomic Variants.",
        trackCount: 3,
        addsAsTrackSet: true,
        load: () => import("./library/dgv-plus.json"),
      },
      {
        id: "gwas-catalog",
        assembly: "hg38",
        name: "GWAS Catalog",
        description: "NHGRI-EBI GWAS Catalog associations from the UCSC hg38 table.",
        trackCount: 1,
        load: () => import("./library/gwas-catalog.json"),
      },
    ],
  },
  {
    id: "ucsc-assembly-repeats",
    assembly: "hg38",
    name: "Repeat annotations",
    description: "UCSC hg38 Simple Repeats, Gaps, and Segmental Duplications.",
    trackCount: 3,
    load: () => import("./library/ucsc-assembly-repeats.json"),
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

/** The Library's tree items, for an assembly or every one. */
export function libraryItems(assembly?: string): LibraryItem[] {
  const matches = (entry: IndexEntry) => assembly === undefined || entry.assembly === assembly;
  const collection = ({ load: _load, ...entry }: IndexEntry, group?: LibraryGroup) => ({
    ...entry,
    group,
  });

  return libraryIndex.flatMap<LibraryItem>((item) => {
    if (!("collections" in item)) return matches(item) ? [collection(item)] : [];

    const { collections, ...group } = item;
    const shown = collections.filter(matches).map((entry) => collection(entry, group));
    return shown.length > 0 ? [{ ...group, collections: shown }] : [];
  });
}

/** The Library's collections, for an assembly or every one, in the order the tree lists them. */
export function libraryCollections(assembly?: string): LibraryCollection[] {
  return libraryItems(assembly).flatMap((item) =>
    "collections" in item ? item.collections : [item],
  );
}

/**
 * The title of the track set that adding the Library tracks `trackIds` groups them in: the
 * collection's name when they are every track of a collection marked `addsAsTrackSet`, and
 * otherwise undefined. Temporary, as `addsAsTrackSet` is.
 */
export function libraryTrackSetTitle(trackIds: readonly string[]): string | undefined {
  const [collectionId] = trackIds[0]?.split("::") ?? [];
  const collection = libraryCollections().find(({ id }) => id === collectionId);
  if (!collection?.addsAsTrackSet) return undefined;
  const ids = new Set(trackIds);
  const whole =
    ids.size === collection.trackCount &&
    trackIds.every((id) => id.startsWith(`${collectionId}::`));
  return whole ? collection.name : undefined;
}

/** A Library collection's file as it is stored. Rejects for an ID the index doesn't list. */
export async function loadLibraryFile(id: string): Promise<unknown> {
  const entry = libraryIndex
    .flatMap((item) => ("collections" in item ? item.collections : [item]))
    .find((each) => each.id === id);
  if (!entry) throw new Error(`No Library collection has the ID ${id}`);
  return (await entry.load()).default;
}

/**
 * A Library collection's tracks, and the metadata fields that group them when it opens,
 * outermost first.
 */
export type LibraryContents = { tracks: LibraryTrack[]; grouping: string[] };

/** A Library collection's tracks and grouping, loading its file. Rejects when the file can't load. */
export async function readLibraryCollection(id: string): Promise<LibraryContents> {
  const { tracks, grouping = [] } = libraryCollectionSchema.parse(await loadLibraryFile(id));
  return {
    tracks: tracks.map(({ base: { id: entryId, ...base }, ...entry }) => ({
      id: libraryTrackId(id, entryId),
      collectionId: id,
      entry: { ...entry, base },
    })),
    grouping,
  };
}
