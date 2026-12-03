import type { TrackEntry } from "../schema";
import {
  bigserial,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/** Tracks users saved as their own ("My tracks"). */
export const savedTracksTable = pgTable(
  "saved_tracks",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Clerk user ID. */
    owner: text().notNull(),
    assembly: text().notNull(),
    entry: jsonb().$type<TrackEntry>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("saved_tracks_owner_idx").on(table.owner, table.assembly)],
);

/** Users' collections. Each holds tracks of its one assembly. */
export const collectionsTable = pgTable(
  "collections",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Clerk user ID. */
    owner: text().notNull(),
    assembly: text().notNull(),
    name: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("collections_owner_idx").on(table.owner, table.assembly)],
);

/**
 * The tracks each collection holds: a saved track's ID or a Library track's qualified ID.
 * Deleting a saved track deletes its rows here in the same transaction.
 */
export const collectionTracksTable = pgTable(
  "collection_tracks",
  {
    collectionId: uuid("collection_id")
      .notNull()
      .references(() => collectionsTable.id, { onDelete: "cascade" }),
    trackId: text("track_id").notNull(),
    /** Orders a collection's tracks by when they were added. */
    position: bigserial({ mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.collectionId, table.trackId] }),
    index("collection_tracks_track_idx").on(table.trackId),
  ],
);
