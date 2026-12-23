import { z } from "zod";
import { maxSessionBytes, maxSessionTracks } from "../browser/limits.ts";
import { snapshotTrackSchema, upgradePreviewBigWig } from "../browser/snapshot.ts";
import { maxTrackMetadataBytes, metadataBytes } from "../browser/trackMetadata.ts";

// The limits of one account's collections. Change them here.
/** The most collections an account keeps, across assemblies, besides the built-in ones. */
export const maxCollections = 50;
/** The most tracks one collection holds, other than Default tracks. */
export const maxCollectionTracks = 500;
/** The most tracks Default tracks holds: as many as a new session has room for below its ruler. */
export const maxDefaultTracks = maxSessionTracks - 1;
/** The most tracks one request adds or names. */
export const maxTracksPerRequest = 200;
/**
 * The most bytes of track JSON an account keeps across all its collections: ten sessions' worth.
 * It bounds a collection listing too, which returns every track of an assembly at once.
 */
export const maxAccountTrackBytes = 10 * maxSessionBytes;

/** How long deleted collections and tracks wait in Recently deleted before they're purged. */
export const trashDays = 30;

/**
 * The collections every account has for each assembly, which can't be renamed or deleted, in the
 * order they're listed after the user's own. `customTracks` gets the tracks an agent saves without
 * naming a collection; `defaultTracks` holds the tracks new sessions start with, as copies.
 */
export const builtInSchema = z.enum(["customTracks", "defaultTracks"]);
export type BuiltIn = z.infer<typeof builtInSchema>;
export const builtInNames: Record<BuiltIn, string> = {
  customTracks: "My custom tracks",
  defaultTracks: "Default tracks",
};

/**
 * A track as a collection holds it, as a recipe: its type, display settings, configuration, and
 * metadata, complete so that a session can take it without the track modules filling in
 * defaults. The collection track's own ID names it.
 */
export const trackEntrySchema = snapshotTrackSchema
  .omit({ source: true })
  .extend({ base: snapshotTrackSchema.shape.base.omit({ id: true }) })
  .overwrite(upgradePreviewBigWig);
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
export const storedEntrySchema = trackEntrySchema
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

export const collectionNameSchema = z.string().trim().min(1).max(200);
const assemblySchema = z.string().min(1);

/**
 * One track of a collection, held by value: the same file in two collections is two tracks, each
 * with its own settings. A copy of a Library track keeps no link to it: tracks pair by the file
 * they show.
 */
export const collectionTrackSchema = z.strictObject({
  id: collectionTrackIdSchema,
  entry: trackEntrySchema,
});
export type CollectionTrack = z.infer<typeof collectionTrackSchema>;

/** One of the acting user's collections, with its tracks in its order: as they were added, until someone reorders them. */
export const collectionSchema = z.strictObject({
  id: collectionIdSchema,
  assembly: z.string(),
  name: z.string(),
  /** Which built-in collection it is, or null for one the user made. */
  builtIn: builtInSchema.nullable(),
  tracks: z.array(collectionTrackSchema),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type Collection = z.infer<typeof collectionSchema>;

/** The most tracks a collection holds. */
export const trackLimit = ({ builtIn }: Pick<Collection, "builtIn">) =>
  builtIn === "defaultTracks" ? maxDefaultTracks : maxCollectionTracks;

/** Compares collections to list the built-in ones last, in their own order. */
export function builtInLast(a: Pick<Collection, "builtIn">, b: Pick<Collection, "builtIn">) {
  const place = ({ builtIn }: Pick<Collection, "builtIn">) =>
    builtIn === null ? -1 : builtInSchema.options.indexOf(builtIn);
  return place(a) - place(b);
}

/** The acting user's collections for one assembly, oldest first. */
export const collectionsOverviewSchema = z.strictObject({
  collections: z.array(collectionSchema),
});
export type CollectionsOverview = z.infer<typeof collectionsOverviewSchema>;

/** A track to add, by its entry. */
export const newTrackSchema = z.strictObject({ entry: storedEntrySchema });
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

/** Fields to add or replace in a record, and names of fields to remove. The others stay. */
const fieldChangesSchema = <Value extends z.ZodType>(value: Value) =>
  z.strictObject({
    set: z.record(z.string(), value).optional(),
    remove: z.array(z.string()).optional(),
  });

/** Changes to settings, and within groups of them, such as a BAM track's coverage, by name. */
type SettingChanges = z.infer<ReturnType<typeof fieldChangesSchema<z.ZodJSONSchema>>> & {
  groups?: Record<string, SettingChanges> | undefined;
};
const settingChangesSchema: z.ZodType<SettingChanges, SettingChanges> = z.strictObject({
  ...fieldChangesSchema(z.json()).shape,
  get groups() {
    return z.record(z.string(), settingChangesSchema).optional();
  },
});

/** What an edit changes in a track's entry. What it leaves out stays as it is. */
export const trackChangeSchema = z.strictObject({
  type: trackEntrySchema.shape.type.optional(),
  base: trackEntrySchema.shape.base.partial().optional(),
  config: settingChangesSchema.optional(),
  metadata: fieldChangesSchema(trackEntrySchema.shape.metadata.unwrap().valueType).optional(),
});
export type TrackChange = z.infer<typeof trackChangeSchema>;

export const trackEditSchema = z.strictObject({
  trackId: collectionTrackIdSchema,
  change: trackChangeSchema,
});
export type TrackEdit = z.infer<typeof trackEditSchema>;

/** Edits to a collection's tracks, saved together or not at all: up to every track it holds. */
export const editTracksInputSchema = z.strictObject({
  edits: z
    .array(trackEditSchema)
    .min(1)
    .max(maxCollectionTracks)
    .refine((edits) => new Set(edits.map(({ trackId }) => trackId)).size === edits.length, {
      message: "Edit each track once",
    }),
});

export const collectionTracksInputSchema = z.strictObject({ trackIds: trackIdsSchema });

/**
 * Tracks to remove from a collection. They go to Recently deleted, unless `permanently`, as
 * when Undo takes back tracks just added.
 */
export const removeTracksInputSchema = collectionTracksInputSchema.extend({
  permanently: z.boolean().optional(),
});

/** A place in a collection's order: either end, or before one of its tracks. */
export const trackPlaceSchema = z.union([
  z.enum(["start", "end"]),
  z.strictObject({ before: collectionTrackIdSchema }),
]);
export type TrackPlace = z.infer<typeof trackPlaceSchema>;

/**
 * Tracks to put together at a place in their collection's order, in the order named: up to every
 * track it holds, which puts the whole collection in order.
 */
export const reorderTracksInputSchema = z.strictObject({
  trackIds: z
    .array(collectionTrackIdSchema)
    .min(1)
    .max(maxCollectionTracks)
    .transform((ids) => [...new Set(ids)]),
  to: trackPlaceSchema,
});
export type ReorderTracksInput = z.input<typeof reorderTracksInputSchema>;

/** Tracks to copy or move to another collection of the same assembly. */
export const transferTracksInputSchema = z.strictObject({
  to: collectionIdSchema,
  trackIds: trackIdsSchema,
});

/** A collection after tracks were added to it, and the IDs of the added tracks. */
export const addedTracksSchema = z.strictObject({
  collection: collectionSchema,
  added: z.array(z.string()),
});
export type AddedTracks = z.infer<typeof addedTracksSchema>;

/**
 * A collection after new tracks took the place of those it held, with the IDs of the new ones and
 * of the replaced ones, which are in Recently deleted.
 */
export const replacedTracksSchema = addedTracksSchema.extend({ replaced: z.array(z.string()) });
export type ReplacedTracks = z.infer<typeof replacedTracksSchema>;

/** A replacement to take back, by the IDs of the tracks it added and of those it replaced. */
export const undoReplaceInputSchema = z.strictObject({
  added: trackIdsSchema,
  replaced: z.array(collectionTrackIdSchema).max(maxCollectionTracks),
});
export type UndoReplaceInput = z.input<typeof undoReplaceInputSchema>;

/** Deleted collections and tracks, by ID, to restore or delete forever. */
export const trashItemsInputSchema = z
  .strictObject({
    collectionIds: z.array(collectionIdSchema).max(maxTracksPerRequest).default([]),
    trackIds: z.array(collectionTrackIdSchema).max(maxTracksPerRequest).default([]),
  })
  .refine(({ collectionIds, trackIds }) => collectionIds.length + trackIds.length > 0, {
    message: "Name at least one collection or track",
  });
export type TrashItemsInput = z.input<typeof trashItemsInputSchema>;

/**
 * What the user deleted for an assembly, newest first: collections, each coming back with the
 * tracks it held, and tracks removed on their own from collections that still exist. Each waits
 * `trashDays` from `deletedAt` before it's purged.
 */
export const trashSchema = z.strictObject({
  collections: z.array(
    z.strictObject({
      id: collectionIdSchema,
      name: z.string(),
      trackCount: z.number().int(),
      deletedAt: z.coerce.date(),
    }),
  ),
  tracks: z.array(
    z.strictObject({
      id: collectionTrackIdSchema,
      collectionId: collectionIdSchema,
      collectionName: z.string(),
      entry: trackEntrySchema,
      deletedAt: z.coerce.date(),
    }),
  ),
});
export type Trash = z.infer<typeof trashSchema>;

/** How many collections and tracks emptying Recently deleted deleted for good. */
export const emptiedTrashSchema = z.strictObject({
  collections: z.number().int(),
  tracks: z.number().int(),
});
export type EmptiedTrash = z.infer<typeof emptiedTrashSchema>;

/** The collections a restore brought back or put tracks back into, with their tracks. */
export const restoredSchema = z.strictObject({ collections: z.array(collectionSchema) });
export type Restored = z.infer<typeof restoredSchema>;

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
  "BUSY",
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
