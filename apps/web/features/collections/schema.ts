import { z } from "zod";
import { maxSessionBytes, maxSessionTracks } from "../browser/limits.ts";
import { browserSnapshotSchema } from "../browser/snapshot.ts";
import { maxTrackMetadataBytes, metadataBytes } from "../browser/trackMetadata.ts";

// The limits of one account's collections. Change them here.
/** The most collections an account keeps, across assemblies. */
export const maxCollections = 50;
/** The most tracks one collection holds. */
export const maxCollectionTracks = 500;
/** The most tracks one request adds or names. */
export const maxTracksPerRequest = 200;
/**
 * The most bytes of track JSON an account keeps across all its collections: ten sessions' worth.
 * It bounds a collection listing too, which returns every track of an assembly at once.
 */
export const maxAccountTrackBytes = 10 * maxSessionBytes;

/** The name the default collection starts with. Users can rename it. */
export const defaultCollectionName = "Default collection";

const snapshotTrackSchema = browserSnapshotSchema.shape.tracks.element;

/**
 * A track as a collection holds it, as a recipe: its type, display settings, configuration, and
 * metadata, complete so that a session can take it without the track modules filling in
 * defaults. The collection track's own ID names it.
 */
export const trackEntrySchema = snapshotTrackSchema.omit({ source: true }).extend({
  base: snapshotTrackSchema.shape.base.omit({ id: true }),
});
export type TrackEntry = z.infer<typeof trackEntrySchema>;

/**
 * The most bytes of JSON one track may take in a collection: a session's share per track. Its
 * metadata has the session's per-track limit too. A session also holds each track's ID and its
 * own state, so many tracks near this size may still be more than it saves; the session's own
 * limit applies when they are loaded.
 */
export const maxCollectionTrackBytes = Math.floor(maxSessionBytes / maxSessionTracks);

/** A track entry's size as JSON, which the per-track and per-account limits count. */
export const entryBytes = (entry: TrackEntry) =>
  new TextEncoder().encode(JSON.stringify(entry)).length;

/** A track entry a request stores, within the limits a session puts on one track. */
const storedEntrySchema = trackEntrySchema
  .refine((entry) => !entry.metadata || metadataBytes(entry.metadata) <= maxTrackMetadataBytes, {
    message: `A track's metadata is limited to ${maxTrackMetadataBytes.toLocaleString("en-US")} bytes as JSON`,
    path: ["metadata"],
  })
  .refine((entry) => entryBytes(entry) <= maxCollectionTrackBytes, {
    message: `A track is limited to ${maxCollectionTrackBytes.toLocaleString("en-US")} bytes as JSON`,
  });

/** Collections and their tracks are named by database-generated UUIDs. */
export const collectionIdSchema = z.uuid();
export const collectionTrackIdSchema = z.uuid();

/** A Library track's qualified track ID (`collection::entry`). */
export const libraryTrackIdSchema = z
  .string()
  .regex(/^[^:]+::[^:]+$/, "Expected a Library track ID, such as collection::entry");

export const collectionNameSchema = z.string().trim().min(1).max(200);
const assemblySchema = z.string().min(1);

/**
 * One track of a collection, held by value: the same file in two collections is two tracks, each
 * with its own settings. A track copied from the Library records it as its `origin`.
 */
export const collectionTrackSchema = z.strictObject({
  id: collectionTrackIdSchema,
  entry: trackEntrySchema,
  origin: libraryTrackIdSchema.optional(),
});
export type CollectionTrack = z.infer<typeof collectionTrackSchema>;

/**
 * One of the acting user's collections, with its tracks in the order they were added. The
 * default collection gets the tracks a save puts in no named collection.
 */
export const collectionSchema = z.strictObject({
  id: collectionIdSchema,
  assembly: z.string(),
  name: z.string(),
  isDefault: z.boolean(),
  tracks: z.array(collectionTrackSchema),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type Collection = z.infer<typeof collectionSchema>;

/** The acting user's collections for one assembly, oldest first. */
export const collectionsOverviewSchema = z.strictObject({
  collections: z.array(collectionSchema),
});
export type CollectionsOverview = z.infer<typeof collectionsOverviewSchema>;

/** A track to add: its entry, and the Library track it was copied from, if any. */
export const newTrackSchema = z.strictObject({
  entry: storedEntrySchema,
  origin: libraryTrackIdSchema.optional(),
});
export type NewTrack = z.infer<typeof newTrackSchema>;

const newTracksSchema = z.array(newTrackSchema).min(1).max(maxTracksPerRequest);

const trackIdsSchema = z
  .array(collectionTrackIdSchema)
  .min(1)
  .max(maxTracksPerRequest)
  .transform((ids) => [...new Set(ids)]);

export const createCollectionInputSchema = z.strictObject({
  assembly: assemblySchema,
  name: collectionNameSchema,
  /** Tracks the collection starts with. */
  tracks: newTracksSchema.optional(),
});
export type CreateCollectionInput = z.input<typeof createCollectionInputSchema>;

export const renameCollectionInputSchema = z.strictObject({ name: collectionNameSchema });

export const addTracksInputSchema = z.strictObject({ tracks: newTracksSchema });
export type AddTracksInput = z.input<typeof addTracksInputSchema>;

/** Tracks saved without naming a collection, which go to the assembly's default collection. */
export const saveTracksInputSchema = z.strictObject({
  assembly: assemblySchema,
  tracks: newTracksSchema,
});
export type SaveTracksInput = z.input<typeof saveTracksInputSchema>;

export const editTrackInputSchema = z.strictObject({ entry: storedEntrySchema });

export const collectionTracksInputSchema = z.strictObject({ trackIds: trackIdsSchema });

/** Tracks to copy or move to another collection of the same assembly. */
export const transferTracksInputSchema = z.strictObject({
  to: collectionIdSchema,
  trackIds: trackIdsSchema,
});

/** The files of a session's tracks, as `trackFile` names them, to look for in the Library. */
export const libraryOriginsInputSchema = z.strictObject({
  assembly: assemblySchema,
  files: z.array(z.string().min(1)).max(maxSessionTracks),
});

/** The qualified IDs of the Library tracks that show the files asked about, by file. */
export const libraryOriginsSchema = z.strictObject({
  origins: z.record(z.string(), libraryTrackIdSchema),
});

/** A collection after tracks were added to it, and the IDs of the added tracks. */
export const addedTracksSchema = z.strictObject({
  collection: collectionSchema,
  added: z.array(z.string()),
});
export type AddedTracks = z.infer<typeof addedTracksSchema>;

export const removedTracksSchema = z.strictObject({
  collection: collectionSchema,
  removed: z.array(z.string()),
});
export type RemovedTracks = z.infer<typeof removedTracksSchema>;

export const movedTracksSchema = z.strictObject({
  from: collectionSchema,
  to: collectionSchema,
  moved: z.array(z.string()),
});
export type MovedTracks = z.infer<typeof movedTracksSchema>;

export const collectionsErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "UNAUTHENTICATED",
  "NOT_FOUND",
  "TRACK_NOT_FOUND",
  "ASSEMBLY_MISMATCH",
  "LIMIT",
]);
export type CollectionsErrorCode = z.infer<typeof collectionsErrorCodeSchema>;

/** The body of a rejected collections request. Server failures have no code. */
export const collectionsErrorSchema = z.object({
  code: collectionsErrorCodeSchema,
  message: z.string(),
});

export class CollectionsError extends Error {
  constructor(
    readonly code: CollectionsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CollectionsError";
  }
}
