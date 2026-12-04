import type { AnyTrackInstance } from "@weng-lab/genomebrowser";
import { libraryCollections, libraryTracks, type LibraryTrack } from "./library";
import {
  trackEntrySchema,
  type Collection,
  type CollectionTrack,
  type NewTrack,
  type TrackEntry,
} from "./schema";

/** What the Collections page shows: the user's collections, one of them, or the Library. */
export type CollectionsView =
  | { kind: "mine" }
  | { kind: "collection"; id: string }
  | { kind: "library" }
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

/** The tracks a view lists, or undefined for the view that lists the user's collections. */
export function viewTracks(
  view: CollectionsView,
  assembly: string,
  collections: readonly Collection[],
): TrackRow[] | undefined {
  switch (view.kind) {
    case "mine":
      return undefined;
    case "collection":
      return (collections.find(({ id }) => id === view.id)?.tracks ?? []).map(collectionTrackRow);
    case "library":
      return libraryTracks(assembly).map(libraryTrackRow);
    case "libraryCollection": {
      const tracks = new Map(libraryTracks(assembly).map((track) => [track.id, track]));
      const collection = libraryCollections(assembly).find(({ id }) => id === view.id);
      return (collection?.trackIds ?? []).map((id) => libraryTrackRow(tracks.get(id)!));
    }
  }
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
