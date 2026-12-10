import { z } from "zod";
import encodeAggregateSignals from "./library/encode-aggregate-signals.json";
import referenceAnnotations from "./library/reference-annotations.json";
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

/** The curated collections shipped with the app, read-only to everyone. Add files to the list. */
export const libraryCollectionFiles: unknown[] = [encodeAggregateSignals, referenceAnnotations];

/** A track of a Library collection, named by its qualified track ID. */
export type LibraryTrack = { id: string; collectionId: string; entry: TrackEntry };

export type LibraryCollection = {
  id: string;
  assembly: string;
  name: string;
  description?: string;
  /** Qualified track IDs, in the collection's order. */
  trackIds: string[];
};

/** A Library track's qualified track ID: its collection's ID and its own, joined by `::`. */
export const libraryTrackId = (collectionId: string, entryId: string) =>
  `${collectionId}::${entryId}`;

/** Whether a track ID names a Library track rather than a saved one. */
export const isLibraryTrackId = (id: string) => id.includes("::");

function readLibrary() {
  const collections: LibraryCollection[] = [];
  const tracks = new Map<string, LibraryTrack>();
  for (const file of libraryCollectionFiles) {
    const {
      id,
      assembly,
      label,
      description,
      tracks: entries,
    } = libraryCollectionSchema.parse(file);
    const trackIds = entries.map(({ base: { id: entryId, ...base }, ...entry }) => {
      const trackId = libraryTrackId(id, entryId);
      tracks.set(trackId, { id: trackId, collectionId: id, entry: { ...entry, base } });
      return trackId;
    });
    collections.push({ id, assembly, name: label, description, trackIds });
  }
  return { collections, tracks };
}

const library = readLibrary();

/** The Library's collections for an assembly, in the order they are listed. */
export function libraryCollections(assembly: string): LibraryCollection[] {
  return library.collections.filter((collection) => collection.assembly === assembly);
}

/** Every Library track for an assembly, in collection order. */
export function libraryTracks(assembly: string): LibraryTrack[] {
  return libraryCollections(assembly).flatMap(({ trackIds }) =>
    trackIds.map((id) => library.tracks.get(id)!),
  );
}

/** The Library track a qualified track ID names, with its collection's assembly. */
export function findLibraryTrack(id: string): (LibraryTrack & { assembly: string }) | undefined {
  const track = library.tracks.get(id);
  if (!track) return undefined;
  const { assembly } = library.collections.find(({ id }) => id === track.collectionId)!;
  return { ...track, assembly };
}
