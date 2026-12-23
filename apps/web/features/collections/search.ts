import {
  urlTrackFileTypes,
  urlTrackTypeLabels,
  urlTrackTypeSchema,
} from "../browser/urlTrackTypes";
import type { TrackEntry } from "./schema";

/** A metadata value as tracks store it. */
type MetadataValue = string | number | boolean | null;

/** A track a search looks through: a Library track or one of the user's, with its collection. */
export type SearchedTrack = {
  id: string;
  collection: { id: string; name: string };
  entry: TrackEntry;
};

/** What a search asks for. Every part given must match. */
export type TrackSearch = {
  /**
   * Words that must each appear, ignoring case, in the track's title, type, kind, file type, or a
   * metadata value, as `matchesWords` matches them.
   */
  query?: string;
  /**
   * Values that metadata fields must hold. Field names and text values match ignoring case;
   * numbers and true or false must be equal.
   */
  metadata?: Readonly<Record<string, MetadataValue>>;
};

/** A metadata field across the tracks a search found. */
export type FieldSummary = {
  name: string;
  /** How many of the tracks have it. */
  tracks: number;
  /** How many values it holds across them. */
  distinctValues: number;
  /** Each value and how many tracks hold it, most first, when the field has few values. */
  values?: { value: MetadataValue; tracks: number }[];
};

/** Fields with more values than this list none, as their values are mostly unique labels. */
export const maxListedValues = 25;

const folded = (value: MetadataValue) =>
  typeof value === "string" ? value.toLocaleLowerCase("en-US") : value;

// What each track type shows and the file it reads. Types not listed show their type ID.
const trackKinds: Record<string, { kind: string; fileType: string }> = {
  ...Object.fromEntries(
    urlTrackTypeSchema.options.map((type) => [
      type,
      { kind: urlTrackTypeLabels[type], fileType: urlTrackFileTypes[type] },
    ]),
  ),
  "problematic-regions": { kind: "Problematic regions", fileType: "BigBed" },
  dbsnp: { kind: "Population variants", fileType: "BigBed" },
  clinvar: { kind: "Clinical variants", fileType: "BigBed" },
  clingen: { kind: "Clinical gene curation", fileType: "BigBed" },
  dgv: { kind: "Structural variants", fileType: "BigBed" },
  gwas: { kind: "GWAS Catalog", fileType: "BigBed" },
  hgnc: { kind: "Gene annotation", fileType: "BigBed" },
  gnomad: { kind: "gnomAD", fileType: "BigBed" },
  "ucsc-annotations": { kind: "Repeat annotations", fileType: "BigBed" },
  repeatmasker: { kind: "Repeat annotations", fileType: "BigBed" },
};

/** What tracks of `type` show, such as Signal, and the type of file they read, such as BigWig. */
export const typeKind = (type: string) => trackKinds[type] ?? { kind: type, fileType: type };

/** What the track shows, which its dataset can say better than its type, and its type of file. */
export function trackKind({ type, config }: TrackEntry) {
  if (type === "ucsc-annotations" && config.dataset === "phastConsElements100way") {
    return { kind: "Conserved elements", fileType: "BigBed" };
  }
  return typeKind(type);
}

/** The words of a search, in lowercase. */
export const searchWords = (query: string) =>
  query.toLocaleLowerCase("en-US").split(/\s+/).filter(Boolean);

/**
 * Whether every one of `words` (from `searchWords`) appears in the entry's title, type, kind, file
 * type, or a metadata value, ignoring case. Every search of tracks matches this way: the
 * Collections page's, the Tracks panel's, the Library's on the server, and agents'.
 */
export function matchesWords(entry: TrackEntry, words: readonly string[]) {
  const { kind, fileType } = trackKind(entry);
  const text = [
    entry.base.title,
    entry.type,
    kind,
    fileType,
    ...Object.values(entry.metadata ?? {}).map(String),
  ]
    .join("\n")
    .toLocaleLowerCase("en-US");
  return words.every((word) => text.includes(word));
}

/** The tracks that match `search`, in the order given. */
export function searchTracks<T extends SearchedTrack>(
  tracks: readonly T[],
  { query = "", metadata = {} }: TrackSearch,
): T[] {
  const words = searchWords(query);
  const wanted = Object.entries(metadata).map(
    ([name, value]) => [name.toLocaleLowerCase("en-US"), folded(value)] as const,
  );
  return tracks.filter(({ entry }) => {
    const fields = Object.entries(entry.metadata ?? {});
    const matchesFields = wanted.every(([name, value]) =>
      fields.some(
        ([field, held]) => field.toLocaleLowerCase("en-US") === name && folded(held) === value,
      ),
    );
    return matchesFields && matchesWords(entry, words);
  });
}

/**
 * The metadata fields `tracks` hold, in the order they first appear, with how many tracks hold
 * each and, for fields with at most `maxListedValues` values, each value with its count.
 */
export function summarizeFields(tracks: readonly SearchedTrack[]): FieldSummary[] {
  const fields = new Map<string, Map<string, { value: MetadataValue; tracks: number }>>();
  const holders = new Map<string, number>();
  for (const { entry } of tracks) {
    for (const [name, value] of Object.entries(entry.metadata ?? {})) {
      holders.set(name, (holders.get(name) ?? 0) + 1);
      let values = fields.get(name);
      if (!values) fields.set(name, (values = new Map()));
      // JSON tells 1 from "1", as the stored values do.
      const key = JSON.stringify(value);
      const counted = values.get(key);
      if (counted) counted.tracks += 1;
      else values.set(key, { value, tracks: 1 });
    }
  }
  return [...fields].map(([name, values]) => ({
    name,
    tracks: holders.get(name) ?? 0,
    distinctValues: values.size,
    ...(values.size <= maxListedValues && {
      values: [...values.values()].toSorted((a, b) => b.tracks - a.tracks),
    }),
  }));
}
