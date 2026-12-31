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
    trackEntrySchema.safeExtend({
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
  /** Metadata field to show as the track label within its default groups. */
  groupedTrackLabel?: string;
  /** These files are offered as curated tracks when entered as custom URLs. */
  libraryOnly?: true;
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
 * between groups. Keep collection IDs stable: the Collections page's URLs name them. Add a file
 * here; a test checks each entry against its file. Generated collections, in a folder per source,
 * come with their own index, which their script writes.
 */
const libraryIndex: (LibraryGroup & { collections: IndexEntry[] })[] = [
  {
    id: "gene-annotations",
    name: "Gene Annotations",
    collections: [
      {
        id: "gencode-genes",
        assembly: "hg38",
        name: "GENCODE",
        description: "GENCODE Basic and Comprehensive gene annotations for seven hg38 releases.",
        trackCount: 14,
        groupedTrackLabel: "Annotation set",
        load: () => import("./library/gencode-genes.json"),
      },
      {
        id: "gencode-genes-mm10",
        assembly: "mm10",
        name: "GENCODE",
        description:
          "GENCODE Basic and Comprehensive gene annotations for mouse release vM25 (mm10).",
        trackCount: 2,
        groupedTrackLabel: "Annotation set",
        load: () => import("./library/gencode-genes-mm10.json"),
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
    id: "regulation-epigenomics",
    name: "Regulation and Epigenomics",
    collections: [
      {
        id: "wgEncodeReg4MarkH3k27ac",
        assembly: "hg38",
        name: "Layered ENCODE4 H3K27ac",
        description:
          "Organ-averaged H3K27ac ChIP-seq enrichment from the UCSC ENCODE4 Regulation track.",
        trackCount: 1,
        load: () => import("./library/wgEncodeReg4MarkH3k27ac.json"),
      },
      {
        id: "encode4RegMarkH3k27ac-mm10",
        assembly: "mm10",
        name: "Layered ENCODE4 H3K27ac",
        description:
          "Organ-averaged H3K27ac ChIP-seq enrichment from UCSC ENCODE4 Regulation for mm10.",
        trackCount: 1,
        load: () => import("./library/encode4RegMarkH3k27ac-mm10.json"),
      },
    ],
  },
  {
    id: "evolutionary-conservation",
    name: "Evolutionary Conservation",
    collections: [
      {
        id: "cons100way",
        assembly: "hg38",
        name: "Conservation",
        description:
          "Conserved elements and basewise phyloP and phastCons scores from the hg38 100-way vertebrate alignment.",
        trackCount: 3,
        addsAsTrackSet: true,
        load: () => import("./library/cons100way.json"),
      },
      {
        id: "cons60way",
        assembly: "mm10",
        name: "Conservation",
        description:
          "Basewise phyloP and phastCons scores from the mm10 60-way vertebrate alignment.",
        trackCount: 2,
        addsAsTrackSet: true,
        load: () => import("./library/cons60way.json"),
      },
    ],
  },
  {
    id: "population-variation",
    name: "Population Variation",
    collections: [
      {
        id: "dbsnp155",
        assembly: "hg38",
        name: "dbSNP",
        description: "All and Common dbSNP build 155 variants from UCSC hg38.",
        trackCount: 2,
        addsAsTrackSet: true,
        load: () => import("./library/dbsnp155.json"),
      },
      {
        id: "gnomad",
        assembly: "hg38",
        name: "gnomAD",
        description:
          "Genome Aggregation Database exome and genome variants, rare CNVs, and transcript constraint in hg38.",
        trackCount: 5,
        addsAsTrackSet: true,
        libraryOnly: true,
        load: () => import("./library/gnomad.json"),
      },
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
    ],
  },
  {
    id: "clinical-disease-associations",
    name: "Clinical and Disease Associations",
    collections: [
      {
        id: "clinvar",
        assembly: "hg38",
        name: "ClinVar",
        description:
          "ClinVar short variants, copy number variants, and interpretations from UCSC hg38.",
        trackCount: 3,
        addsAsTrackSet: true,
        load: () => import("./library/clinvar.json"),
      },
      {
        id: "clingen",
        assembly: "hg38",
        name: "ClinGen",
        description:
          "ClinGen dosage sensitivity, gene–disease validity, and variant curation specifications from UCSC hg38.",
        trackCount: 4,
        addsAsTrackSet: true,
        load: () => import("./library/clingen.json"),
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
    id: "repeats-genome-quality",
    name: "Repeats and Genome Quality",
    collections: [
      {
        id: "ucsc-assembly-repeats",
        assembly: "hg38",
        name: "Repeat Annotations",
        description: "UCSC hg38 RepeatMasker, Simple Repeats, and Segmental Duplications.",
        trackCount: 3,
        load: () => import("./library/ucsc-assembly-repeats.json"),
      },
      {
        id: "problematic",
        assembly: "hg38",
        name: "Problematic Regions",
        description: "ENCODE Blacklist V2 and GRC Exclusions from UCSC hg38.",
        trackCount: 2,
        addsAsTrackSet: true,
        libraryOnly: true,
        load: () => import("./library/problematic.json"),
      },
      {
        id: "assembly-gaps",
        assembly: "hg38",
        name: "Assembly Gaps",
        description: "Gaps in the UCSC hg38 reference assembly.",
        trackCount: 1,
        load: () => import("./library/assembly-gaps.json"),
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
    .flatMap(({ collections }) => collections)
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
