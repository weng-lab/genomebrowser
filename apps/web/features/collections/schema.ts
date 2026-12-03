import { z } from "zod";
import { sessionSnapshotSchema } from "../sessions/snapshot.ts";

// The limits of one account's tracks and collections. Change them here.
/** The most collections an account keeps. */
export const maxCollections = 50;
/** The most tracks an account saves as its own. */
export const maxSavedTracks = 500;
/** The most tracks one collection holds. */
export const maxCollectionTracks = 500;
/** The most tracks one request names. */
export const maxTracksPerRequest = 200;

const sessionTrackSchema = sessionSnapshotSchema.shape.tracks.element;

/**
 * A track saved to an account, as a recipe: its type, display settings, configuration, and
 * metadata, complete so that a session can take it without the track modules filling in
 * defaults. Its ID is the saved track's ID.
 */
export const trackEntrySchema = sessionTrackSchema.omit({ source: true }).extend({
  base: sessionTrackSchema.shape.base.omit({ id: true }),
});
export type TrackEntry = z.infer<typeof trackEntrySchema>;

/** Saved tracks and collections are named by database-generated UUIDs. */
export const savedTrackIdSchema = z.uuid();
export const collectionIdSchema = z.uuid();

/**
 * Names a track that a collection can hold and a session can load: a saved track's ID, or a
 * Library track's qualified track ID (`collection::entry`).
 */
export const trackIdSchema = z.union([
  savedTrackIdSchema,
  z.string().regex(/^[^:]+::[^:]+$/, "Expected a saved track ID or a Library track ID"),
]);

const trackIdsSchema = z
  .array(trackIdSchema)
  .min(1)
  .max(maxTracksPerRequest)
  .transform((ids) => [...new Set(ids)]);

export const collectionNameSchema = z.string().trim().min(1).max(200);
const assemblySchema = z.string().min(1);

/** A track the acting user saved. */
export const savedTrackSchema = z.strictObject({
  id: savedTrackIdSchema,
  assembly: z.string(),
  entry: trackEntrySchema,
  createdAt: z.coerce.date(),
});
export type SavedTrack = z.infer<typeof savedTrackSchema>;

/** One of the acting user's collections. `trackIds` are in the order they were added. */
export const collectionSchema = z.strictObject({
  id: collectionIdSchema,
  assembly: z.string(),
  name: z.string(),
  trackIds: z.array(z.string()),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type Collection = z.infer<typeof collectionSchema>;

/** The acting user's saved tracks and collections for one assembly, oldest first. */
export const collectionsOverviewSchema = z.strictObject({
  tracks: z.array(savedTrackSchema),
  collections: z.array(collectionSchema),
});
export type CollectionsOverview = z.infer<typeof collectionsOverviewSchema>;

export const saveTracksInputSchema = z.strictObject({
  assembly: assemblySchema,
  entries: z.array(trackEntrySchema).min(1).max(maxTracksPerRequest),
  /** A collection of the same assembly that also gets the saved tracks. */
  collectionId: collectionIdSchema.optional(),
});
export type SaveTracksInput = z.input<typeof saveTracksInputSchema>;

export const deleteTracksInputSchema = z.strictObject({
  ids: z.array(savedTrackIdSchema).min(1).max(maxTracksPerRequest),
});

export const createCollectionInputSchema = z.strictObject({
  assembly: assemblySchema,
  name: collectionNameSchema,
  /** Tracks the collection starts with. */
  trackIds: trackIdsSchema.optional(),
});
export type CreateCollectionInput = z.input<typeof createCollectionInputSchema>;

export const renameCollectionInputSchema = z.strictObject({ name: collectionNameSchema });

export const collectionTracksInputSchema = z.strictObject({ trackIds: trackIdsSchema });

export const moveTracksInputSchema = z.strictObject({
  to: collectionIdSchema,
  trackIds: trackIdsSchema,
});

/** What adding tracks to a collection changed: the tracks it added, and those it already had. */
export const addedTracksSchema = z.strictObject({
  collection: collectionSchema,
  added: z.array(z.string()),
  skipped: z.array(z.string()),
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
