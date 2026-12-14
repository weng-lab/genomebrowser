import { trackMetadataFields, type AnyTrackInstance } from "@weng-lab/genomebrowser";
import type { LibraryLoad } from "./collectionsStore";
import type { LibraryTrack } from "./library";
import {
  trackEntrySchema,
  type Collection,
  type CollectionTrack,
  type NewTrack,
  type TrackEntry,
} from "./schema";

/**
 * What the Collections page shows: the user's collections or one of them, or the Library's
 * collections, a group of them, or one of them.
 */
export type CollectionsView =
  | { kind: "mine" }
  | { kind: "collection"; id: string }
  | { kind: "library" }
  | { kind: "libraryGroup"; id: string }
  | { kind: "libraryCollection"; id: string };

/** A track as the page lists it: one of the user's collection tracks, or a Library track. */
export type TrackRow = {
  id: string;
  title: string;
  /** What the track shows, such as Signal. */
  kind: string;
  fileType: string;
  /** Library, for Library tracks and tracks copied from them; Custom for the rest. */
  source: "Library" | "Custom";
  entry: TrackEntry;
  /** The Library track it is or was copied from. */
  origin?: string;
  /** Whether the open session shows its file, when a session is open. */
  inSession?: boolean;
};

// What each track type shows and the file it reads. Types not listed show their type ID.
const trackKinds: Record<string, { kind: string; fileType: string }> = {
  bigwig: { kind: "Signal", fileType: "BigWig" },
  bigbed: { kind: "Regions", fileType: "BigBed" },
  "ccre-bigbed": { kind: "Regions", fileType: "BigBed" },
  gene: { kind: "Gene annotation", fileType: "BigGenePred" },
  bam: { kind: "Alignments", fileType: "BAM" },
};

function trackRow(id: string, entry: TrackEntry, origin: string | undefined): TrackRow {
  const { kind, fileType } = trackKinds[entry.type] ?? { kind: entry.type, fileType: entry.type };
  return {
    id,
    title: entry.base.title,
    kind,
    fileType,
    source: origin ? "Library" : "Custom",
    entry,
    ...(origin && { origin }),
  };
}

export const collectionTrackRow = ({ id, entry, origin }: CollectionTrack) =>
  trackRow(id, entry, origin);
export const libraryTrackRow = ({ id, entry }: LibraryTrack) => trackRow(id, entry, id);

/**
 * The tracks a view lists: one of the user's collections, or a Library collection once loaded.
 * Undefined for views that list collections, and for a Library collection still loading.
 */
export function viewTracks(
  view: CollectionsView,
  collections: readonly Collection[],
  library: Readonly<Record<string, LibraryLoad>>,
): TrackRow[] | undefined {
  switch (view.kind) {
    case "collection":
      return (collections.find(({ id }) => id === view.id)?.tracks ?? []).map(collectionTrackRow);
    case "libraryCollection": {
      const load = library[view.id];
      return load?.status === "ready" ? load.tracks.map(libraryTrackRow) : undefined;
    }
    default:
      return undefined;
  }
}

/** `rows` marked with whether the session showing `files` has them, or as they are without one. */
export function markInSession(rows: TrackRow[], files: ReadonlySet<string> | undefined) {
  if (!files) return rows;
  return rows.map((row) => {
    const file = trackFile(row.entry);
    return { ...row, inSession: file !== undefined && files.has(file) };
  });
}

/** Rows whose title, kind, file type, or metadata contain the search. */
export function searchTracks(rows: readonly TrackRow[], search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return [...rows];
  return rows.filter((row) =>
    [row.title, row.kind, row.fileType, ...Object.values(row.entry.metadata ?? {})].some((value) =>
      String(value).toLowerCase().includes(query),
    ),
  );
}

/** The most text values a metadata column lists to filter by; one with more filters by text. */
const maxListedValues = 30;

/** A metadata field as a column of the grid. */
export type MetadataColumn = {
  /** The field's name, which heads its column. */
  name: string;
  /** Number when every value is a number, else text. */
  type: "number" | "text";
  /** The values, in order, when they are text and few enough to filter by a list of them. */
  values?: string[];
};

/** A track's value for a metadata field, or undefined when it has none. */
export function metadataValue({ metadata }: TrackEntry, name: string) {
  return metadata?.[name] ?? undefined;
}

/** Sorts text as people read it: case aside, and numbers by value. */
const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * The metadata fields the rows use, as columns, in the order the rows first use them or, with
 * `alphabetical`, A–Z. A field whose values are all numbers sorts and filters as numbers; one with
 * few text values filters by a list of them.
 */
export function metadataColumns(
  rows: readonly TrackRow[],
  { alphabetical = false } = {},
): MetadataColumn[] {
  const names = trackMetadataFields(rows.map(({ entry }) => entry));
  return (alphabetical ? names.toSorted(byText) : names).map((name) => {
    const values = rows.flatMap(({ entry }) => metadataValue(entry, name) ?? []);
    if (values.length > 0 && values.every((value) => typeof value === "number"))
      return { name, type: "number" };
    const texts = [...new Set(values.map(String))];
    return texts.length <= maxListedValues
      ? {
          name,
          type: "text",
          values: texts.toSorted(byText),
        }
      : { name, type: "text" };
  });
}

/** A row as a track to add to a collection: a copy of its entry, keeping where it came from. */
export const newTrack = ({ entry, origin }: TrackRow): NewTrack => ({
  entry,
  ...(origin && { origin }),
});

/**
 * The file a track shows, as its type and data URL, or undefined for a track without one, such
 * as the ruler. A session that shows a track's file already has that track.
 */
export function trackFile({ type, config }: { type: string; config: unknown }) {
  const url = (config as { url?: unknown } | undefined)?.url;
  return typeof url === "string" ? `${type} ${url}` : undefined;
}

/** A session track as an entry to save in a collection, or one checked and created from a URL. */
export function entryFromTrack({ type, base, config, metadata }: AnyTrackInstance): TrackEntry {
  const { id: _id, ...rest } = base;
  // Not a clone: JSON leaves out settings cleared to undefined, which `config`'s JSON schema
  // rejects, as a session snapshot does.
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone
  return trackEntrySchema.parse(JSON.parse(JSON.stringify({ type, base: rest, config, metadata })));
}
