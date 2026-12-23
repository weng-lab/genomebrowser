import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import type { LibraryLoad } from "./collectionsStore";
import type { LibraryTrack } from "./library";
import type { Collection, CollectionTrack, TrackEntry } from "./schema";
import { matchesWords, searchWords, trackKind } from "./search";
import { sessionVersions, type InSession } from "./trackVersions";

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
  /** How the open session stands with it, when a session is open. */
  inSession?: InSession;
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

/** `rows` marked with how the session showing `tracks` stands with each, or as they are without one. */
export function markInSession(rows: TrackRow[], tracks: readonly AnyTrackInstance[] | undefined) {
  if (!tracks) return rows;
  const versions = sessionVersions(tracks);
  return rows.map((row) => ({ ...row, inSession: versions(row.entry) }));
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

/** Sorts text as people read it: case aside, and numbers by value. */
export const byText = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * The values of a metadata field to filter by a list of, in order, when it's a category: guessed
 * as at most 30 distinct values of at most 40 characters, not mostly distinct once there are 10 or
 * more. Undefined for anything else, such as notes, which is free text. `kept` is how to read them
 * instead, whatever they are.
 */
export function listedValues(
  values: readonly (string | number | boolean)[],
  kept?: "category" | "text",
): string[] | undefined {
  const texts = values.map(String);
  const distinct = [...new Set(texts)];
  const category =
    distinct.length <= maxListedValues &&
    texts.every((text) => text.length <= maxCategoryLength && !/[\r\n]/.test(text)) &&
    (texts.length < uniqueAfter || distinct.length <= texts.length / 2);
  return (kept ? kept === "category" : category) ? distinct.toSorted(byText) : undefined;
}
