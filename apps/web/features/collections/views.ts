import { trackMetadataFields, type AnyTrackInstance } from "@weng-lab/genomebrowser";
import type { LibraryLoad } from "./collectionsStore";
import type { LibraryTrack } from "./library";
import { trackEntrySchema, type Collection, type CollectionTrack, type TrackEntry } from "./schema";
import { matchesWords, searchWords, trackKind } from "./search";
import { trackFile } from "./trackFile";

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

/** A single grouping supplies context for short labels. Nested groups use full track titles. */
export function shortTrackLabels(grouping: readonly string[], labelBy?: string) {
  return grouping.length === 1 && labelBy ? { groupBy: grouping[0], labelBy } : undefined;
}

/** A track as the page lists it: one of the user's collection tracks, or a Library track. */
export type TrackRow = {
  id: string;
  title: string;
  /** What the track shows, such as Signal. */
  kind: string;
  fileType: string;
  entry: TrackEntry;
  /** Whether the open session shows its file, when a session is open. */
  inSession?: boolean;
};

/** A track of the user's collections or the Library, as the page lists it. */
export function trackRow({ id, entry }: CollectionTrack | LibraryTrack): TrackRow {
  const { kind, fileType } = trackKind(entry.type);
  return { id, title: entry.base.title, kind, fileType, entry };
}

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
      return (collections.find(({ id }) => id === view.id)?.tracks ?? []).map(trackRow);
    case "libraryCollection": {
      const load = library[view.id];
      return load?.status === "ready" ? load.tracks.map(trackRow) : undefined;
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

/**
 * Rows that hold every word of the search, ignoring case, each in their title, type, kind, file
 * type, or a metadata value, as the Library's search on the server and agents' searches match.
 */
export function searchTracks(rows: readonly TrackRow[], search: string) {
  const words = searchWords(search);
  if (words.length === 0) return [...rows];
  return rows.filter(({ entry }) => matchesWords(entry, words));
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

/** A session track as an entry to save in a collection, or one checked and created from a URL. */
export function entryFromTrack({ type, base, config, metadata }: AnyTrackInstance): TrackEntry {
  const { id: _id, ...rest } = base;
  // Not a clone: JSON leaves out settings cleared to undefined, which `config`'s JSON schema
  // rejects, as a session snapshot does.
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone
  return trackEntrySchema.parse(JSON.parse(JSON.stringify({ type, base: rest, config, metadata })));
}
