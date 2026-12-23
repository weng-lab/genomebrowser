import { trackMetadataFields } from "@weng-lab/genomebrowser";
import type { LibraryLoad } from "./collectionsStore";
import type { LibraryTrack } from "./library";
import type { Collection, CollectionTrack, TrackEntry } from "./schema";
import { matchesWords, searchWords, trackKind } from "./search";
import { trackFile } from "./trackFile";

/**
 * What the Collections page shows: the user's collections or one of them, or the Library's
 * collections, a group of them, or one of them.
 */
export type CollectionsView =
  | { kind: "mine" }
  | { kind: "collection"; id: string }
  /** Recently deleted: the user's deleted collections and tracks. */
  | { kind: "trash" }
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
  const { kind, fileType } = trackKind(entry);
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

// Text is a category, which filters by a list of its values and groups well, when its values are
// short and repeat. Long or mostly unique values, such as notes, are free text, which filters by
// what it contains.
/** The most values a category lists. */
const maxListedValues = 30;
/** The longest value a category has, in characters. */
const maxCategoryLength = 40;
/** Fields with at least this many values are free text once most of them differ. */
const uniqueAfter = 10;

/** A metadata field as a column of the grid. */
export type MetadataColumn = {
  /** The field's name, which heads its column. */
  name: string;
  /** Number when every value is a number, else text. */
  type: "number" | "text";
  /** The values, in order, when the text is a category, to filter by a list of them. */
  values?: string[];
};

/** How a metadata column's values are read, which decides how it filters. */
export type MetadataKind = "number" | "category" | "text";

/** How a column reads its values. */
export const columnKind = ({ type, values }: MetadataColumn): MetadataKind =>
  type === "number" ? "number" : values ? "category" : "text";

/** A track's value for a metadata field, or undefined when it has none. */
export function metadataValue({ metadata }: TrackEntry, name: string) {
  return metadata?.[name] ?? undefined;
}

/** Sorts text as people read it: case aside, and numbers by value. */
const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * The metadata fields the rows use, as columns, in the order the rows first use them or, with
 * `alphabetical`, A–Z. A field whose values are all numbers sorts and filters as numbers; one
 * whose text is a category filters by a list of its values (see `metadataColumn`). `kept` gives
 * the fields to read as a kind whatever their values.
 */
export function metadataColumns(
  rows: readonly TrackRow[],
  {
    alphabetical = false,
    kept,
  }: { alphabetical?: boolean; kept?: (name: string) => MetadataKind | undefined } = {},
): MetadataColumn[] {
  const names = trackMetadataFields(rows.map(({ entry }) => entry));
  return (alphabetical ? names.toSorted(byText) : names).map((name) =>
    metadataColumn(
      name,
      rows.flatMap(({ entry }) => metadataValue(entry, name) ?? []),
      kept?.(name),
    ),
  );
}

/**
 * A field as a column, from the values tracks have for it: numbers when every value is one;
 * otherwise text, which is a category when its values are short and repeat, guessed as at most
 * 30 distinct values of at most 40 characters, not mostly distinct once there are 10 or more.
 * Anything else, such as notes, is free text. `kept` is the kind to read them as instead.
 */
export function metadataColumn(
  name: string,
  values: readonly (string | number | boolean)[],
  kept?: MetadataKind,
): MetadataColumn {
  const texts = values.map(String);
  const distinct = [...new Set(texts)];
  const kind = kept ?? guessKind(values, texts, distinct.length);
  if (kind === "number") return { name, type: "number" };
  if (kind === "text") return { name, type: "text" };
  return { name, type: "text", values: distinct.toSorted(byText) };
}

function guessKind(
  values: readonly (string | number | boolean)[],
  texts: readonly string[],
  distinct: number,
): MetadataKind {
  if (values.length > 0 && values.every((value) => typeof value === "number")) return "number";
  const category =
    distinct <= maxListedValues &&
    texts.every((text) => text.length <= maxCategoryLength && !/[\r\n]/.test(text)) &&
    (texts.length < uniqueAfter || distinct <= texts.length / 2);
  return category ? "category" : "text";
}
