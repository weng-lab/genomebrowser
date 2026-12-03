import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import { findLibraryTrack, isLibraryTrackId, libraryCollections, libraryTracks } from "./library";
import { trackEntrySchema, type Collection, type SavedTrack, type TrackEntry } from "./schema";

/** What the Collections page shows: the user's tracks, a collection, or the Library. */
export type CollectionsView =
  | { kind: "mine" }
  | { kind: "ungrouped" }
  | { kind: "collection"; id: string }
  | { kind: "library" }
  | { kind: "libraryCollection"; id: string };

/** A track as the page lists it. */
export type TrackRow = {
  id: string;
  title: string;
  /** What the track shows, such as Signal. */
  kind: string;
  fileType: string;
  library: boolean;
  entry: TrackEntry;
};

/** A collection as the page lists it, or the user's tracks in no collection. */
export type CollectionRow = { id: string; name: string; trackIds: string[]; ungrouped?: true };

// What each track type shows and the file it reads. Types not listed show their type ID.
const trackKinds: Record<string, { kind: string; fileType: string }> = {
  bigwig: { kind: "Signal", fileType: "BigWig" },
  bigbed: { kind: "Regions", fileType: "BigBed" },
  "ccre-bigbed": { kind: "Regions", fileType: "BigBed" },
  gene: { kind: "Gene annotation", fileType: "BigGenePred" },
  bam: { kind: "Alignments", fileType: "BAM" },
};

/** The ID of the row for the user's tracks in no collection. */
export const ungroupedId = "ungrouped";

export function trackRow(id: string, entry: TrackEntry): TrackRow {
  const { kind, fileType } = trackKinds[entry.type] ?? { kind: entry.type, fileType: entry.type };
  return { id, title: entry.base.title, kind, fileType, library: isLibraryTrackId(id), entry };
}

/** The rows of tracks with these IDs that can be shown, in order. */
export function trackRows(ids: readonly string[], saved: readonly SavedTrack[]): TrackRow[] {
  const byId = new Map(saved.map((track) => [track.id, track.entry]));
  return ids.flatMap((id) => {
    const entry = isLibraryTrackId(id) ? findLibraryTrack(id)?.entry : byId.get(id);
    return entry ? [trackRow(id, entry)] : [];
  });
}

/** The user's saved tracks that no collection holds. */
export function ungroupedTrackIds(
  saved: readonly SavedTrack[],
  collections: readonly Collection[],
) {
  const grouped = new Set(collections.flatMap(({ trackIds }) => trackIds));
  return saved.filter(({ id }) => !grouped.has(id)).map(({ id }) => id);
}

/** The user's collections, then the row for their tracks in no collection. */
export function collectionRows(
  saved: readonly SavedTrack[],
  collections: readonly Collection[],
): CollectionRow[] {
  return [
    ...collections.map(({ id, name, trackIds }) => ({ id, name, trackIds })),
    {
      id: ungroupedId,
      name: "Ungrouped",
      trackIds: ungroupedTrackIds(saved, collections),
      ungrouped: true,
    },
  ];
}

/** The tracks a view lists, or undefined for a view that lists collections. */
export function viewTrackIds(
  view: CollectionsView,
  assembly: string,
  saved: readonly SavedTrack[],
  collections: readonly Collection[],
): string[] | undefined {
  switch (view.kind) {
    case "mine":
      return undefined;
    case "ungrouped":
      return ungroupedTrackIds(saved, collections);
    case "collection":
      return collections.find(({ id }) => id === view.id)?.trackIds ?? [];
    case "library":
      return libraryTracks(assembly).map(({ id }) => id);
    case "libraryCollection":
      return libraryCollections(assembly).find(({ id }) => id === view.id)?.trackIds ?? [];
  }
}

export type SortField = "name" | "kind" | "fileType" | "source";
export type TrackSort = { field: SortField | undefined; descending: boolean };

const sortValue: Record<SortField, (row: TrackRow) => string> = {
  name: (row) => row.title,
  kind: (row) => row.kind,
  fileType: (row) => row.fileType,
  source: (row) => (row.library ? "Library" : "My tracks"),
};

/** Rows whose title, kind, file type, or metadata contain the search, in the chosen order. */
export function arrangeTracks(rows: readonly TrackRow[], search: string, sort: TrackSort) {
  const query = search.trim().toLowerCase();
  const matching = query
    ? rows.filter((row) =>
        [row.title, row.kind, row.fileType, ...Object.values(row.entry.metadata ?? {})].some(
          (value) => String(value).toLowerCase().includes(query),
        ),
      )
    : [...rows];
  const { field, descending } = sort;
  if (!field) return matching;
  const direction = descending ? -1 : 1;
  return matching.sort(
    (a, b) => direction * sortValue[field](a).localeCompare(sortValue[field](b)),
  );
}

/** A track checked and created from a URL, as an entry to save as the user's own. */
export function entryFromTrack({ type, base, config, metadata }: AnyTrackInstance): TrackEntry {
  const { id: _id, ...rest } = base;
  // Not a clone: JSON leaves out settings cleared to undefined, which `config`'s JSON schema
  // rejects, as a session snapshot does.
  // react-doctor-disable-next-line react-doctor/no-json-parse-stringify-clone
  return trackEntrySchema.parse(JSON.parse(JSON.stringify({ type, base: rest, config, metadata })));
}
