import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { TrackEntry } from "../schema";

/** Users' collections. Each holds tracks of its one assembly. */
export const collectionsTable = pgTable(
  "collections",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Clerk user ID. */
    owner: text().notNull(),
    assembly: text().notNull(),
    name: text().notNull(),
    /** Gets the tracks a save puts in no named collection. At most one per owner and assembly. */
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /**
     * When the collection was deleted. It waits in Recently deleted, with its tracks, until it's
     * restored or purged.
     */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("collections_owner_idx").on(table.owner, table.assembly),
    // A deleted default doesn't count, so the next save can make a new one.
    uniqueIndex("collections_default_idx")
      .on(table.owner, table.assembly)
      .where(sql`${table.isDefault} and ${table.deletedAt} is null`),
  ],
);

/**
 * The tracks of each collection, held by value: copying a track to another collection makes a
 * new row. A collection's tracks are purged with it.
 */
export const collectionTracksTable = pgTable(
  "collection_tracks",
  {
    id: uuid().primaryKey().defaultRandom(),
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collectionsTable.id, { onDelete: "cascade" }),
    /** Orders a collection's tracks by when they were added. */
    position: bigserial({ mode: "number" }).notNull(),
    /**
     * The track as a session snapshot's track, without its ID, in the current snapshot version.
     * Entries carry no version of their own: a migration that changes the snapshot's track
     * shape rewrites the stored entries too, as they never leave the server unconverted.
     */
    entry: jsonb().$type<TrackEntry>().notNull(),
    /** The entry's size as JSON, which counts toward the owner's storage limit. */
    bytes: integer().notNull(),
    /**
     * When the track was removed on its own. It waits in Recently deleted until it's restored or
     * purged. A track deleted with its collection keeps none: it comes back with the collection.
     */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("collection_tracks_collection_idx").on(table.collectionId, table.position)],
);
