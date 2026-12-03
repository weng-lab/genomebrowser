import "server-only";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type { Identity } from "../../account/server/identity";
import { findLibraryTrack, isLibraryTrackId } from "../library";
import {
  CollectionsError,
  collectionIdSchema,
  collectionTracksInputSchema,
  createCollectionInputSchema,
  deleteTracksInputSchema,
  maxCollections,
  maxCollectionTracks,
  maxSavedTracks,
  moveTracksInputSchema,
  renameCollectionInputSchema,
  saveTracksInputSchema,
  type AddedTracks,
  type Collection,
  type CollectionsOverview,
  type CreateCollectionInput,
  type MovedTracks,
  type RemovedTracks,
  type SavedTrack,
  type SaveTracksInput,
  type TrackEntry,
} from "../schema";
import { collectionTracksTable, collectionsTable, savedTracksTable } from "./table";

/** A track a session can load, by the ID it loads under. */
export type ResolvedTrack = { id: string; entry: TrackEntry; library: boolean };

/**
 * The acting user's saved tracks ("My tracks") and collections. Every operation resolves the
 * user from the injected identity; another user's tracks and collections are reported as not
 * found. Collections hold track IDs, so a saved track can be in several, and Library tracks can
 * be in them too. Adding a track a collection has, or removing one it lacks, changes nothing, so
 * a retried edit is never applied twice.
 */
export type Collections = {
  /** Saved tracks and collections for one assembly, oldest first. */
  list(assembly: string): Promise<CollectionsOverview>;
  /** Save complete track entries as the user's tracks, and add them to a collection when named. */
  saveTracks(input: SaveTracksInput): Promise<SavedTrack[]>;
  /** Delete saved tracks and take them out of every collection. Returns the IDs deleted. */
  deleteTracks(input: { ids: string[] }): Promise<string[]>;
  /** Create a collection, with tracks when given. */
  create(input: CreateCollectionInput): Promise<Collection>;
  rename(id: string, input: { name: string }): Promise<Collection>;
  /** Delete a collection. Its tracks stay saved. */
  remove(id: string): Promise<void>;
  /** Add tracks to a collection, skipping those it has. */
  addTracks(id: string, input: { trackIds: string[] }): Promise<AddedTracks>;
  /** Take tracks out of a collection. Tracks it lacks are ignored. */
  removeTracks(id: string, input: { trackIds: string[] }): Promise<RemovedTracks>;
  /**
   * Move tracks from one collection to another of the same assembly, in one transaction. Every
   * track must be in the first; those the second has already just leave the first.
   */
  moveTracks(id: string, input: { to: string; trackIds: string[] }): Promise<MovedTracks>;
  /**
   * The entries of tracks the user can load into a session of `assembly`, in the given order:
   * their saved tracks and Library tracks.
   */
  resolveTracks(assembly: string, ids: readonly string[]): Promise<ResolvedTrack[]>;
};

type Transaction = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
type Database = NodePgDatabase | Transaction;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new CollectionsError("INVALID_INPUT", z.prettifyError(result.error));
  return result.data;
}

const notFound = () => new CollectionsError("NOT_FOUND", "Collection not found");

const collectionColumns = {
  id: collectionsTable.id,
  assembly: collectionsTable.assembly,
  name: collectionsTable.name,
  createdAt: collectionsTable.createdAt,
  updatedAt: collectionsTable.updatedAt,
};
const savedTrackColumns = {
  id: savedTracksTable.id,
  assembly: savedTracksTable.assembly,
  entry: savedTracksTable.entry,
  createdAt: savedTracksTable.createdAt,
};

export function createCollections({
  db,
  identity,
}: {
  db: NodePgDatabase;
  identity: Identity;
}): Collections {
  async function actingUser() {
    const userId = await identity.userId();
    if (!userId) throw new CollectionsError("UNAUTHENTICATED", "Sign in to use collections");
    return userId;
  }

  /** The user's collection, locked until the transaction ends so edits to it run one at a time. */
  async function lockCollection(tx: Transaction, owner: string, id: string) {
    if (!collectionIdSchema.safeParse(id).success) throw notFound();
    const [row] = await tx
      .select(collectionColumns)
      .from(collectionsTable)
      .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner)))
      .for("update");
    if (!row) throw notFound();
    return row;
  }

  async function trackIdsOf(tx: Database, collectionId: string) {
    const rows = await tx
      .select({ trackId: collectionTracksTable.trackId })
      .from(collectionTracksTable)
      .where(eq(collectionTracksTable.collectionId, collectionId))
      .orderBy(asc(collectionTracksTable.position));
    return rows.map(({ trackId }) => trackId);
  }

  async function touch(tx: Transaction, id: string): Promise<Collection> {
    const [row] = await tx
      .update(collectionsTable)
      .set({ updatedAt: sql`now()` })
      .where(eq(collectionsTable.id, id))
      .returning(collectionColumns);
    return { ...row, trackIds: await trackIdsOf(tx, id) };
  }

  /** Fails unless every ID names a saved track of the user or a Library track, of `assembly`. */
  async function resolve(
    tx: Database,
    owner: string,
    assembly: string,
    ids: readonly string[],
  ): Promise<ResolvedTrack[]> {
    const savedIds = ids.filter((id) => !isLibraryTrackId(id));
    const saved = new Map(
      savedIds.length === 0
        ? []
        : (
            await tx
              .select(savedTrackColumns)
              .from(savedTracksTable)
              .where(and(eq(savedTracksTable.owner, owner), inArray(savedTracksTable.id, savedIds)))
          ).map((row) => [row.id, row]),
    );
    return ids.map((id) => {
      const track = isLibraryTrackId(id) ? findLibraryTrack(id) : saved.get(id);
      if (!track) throw new CollectionsError("TRACK_NOT_FOUND", `No track found for ID ${id}`);
      if (track.assembly !== assembly)
        throw new CollectionsError(
          "ASSEMBLY_MISMATCH",
          `Track ${id} is for ${track.assembly}, not ${assembly}`,
        );
      return { id, entry: track.entry, library: isLibraryTrackId(id) };
    });
  }

  function roomFor(kind: string, limit: number, held: number, adding: number) {
    if (held + adding <= limit) return;
    throw new CollectionsError(
      "LIMIT",
      `${kind} at most ${limit}. ${held} leaves room for ${Math.max(0, limit - held)}, not ${adding}.`,
    );
  }

  async function insertTracks(tx: Transaction, collectionId: string, trackIds: string[]) {
    if (trackIds.length === 0) return;
    await tx
      .insert(collectionTracksTable)
      .values(trackIds.map((trackId) => ({ collectionId, trackId })))
      .onConflictDoNothing();
  }

  return {
    async list(assembly) {
      const owner = await actingUser();
      const [tracks, collections, memberships] = await Promise.all([
        db
          .select(savedTrackColumns)
          .from(savedTracksTable)
          .where(and(eq(savedTracksTable.owner, owner), eq(savedTracksTable.assembly, assembly)))
          .orderBy(asc(savedTracksTable.createdAt), asc(savedTracksTable.id)),
        db
          .select(collectionColumns)
          .from(collectionsTable)
          .where(and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly)))
          .orderBy(asc(collectionsTable.createdAt), asc(collectionsTable.id)),
        db
          .select({
            collectionId: collectionTracksTable.collectionId,
            trackId: collectionTracksTable.trackId,
          })
          .from(collectionTracksTable)
          .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
          .where(and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly)))
          .orderBy(asc(collectionTracksTable.position)),
      ]);
      const held = Map.groupBy(memberships, ({ collectionId }) => collectionId);
      return {
        tracks,
        collections: collections.map((collection) => ({
          ...collection,
          trackIds: (held.get(collection.id) ?? []).map(({ trackId }) => trackId),
        })),
      };
    },

    async saveTracks(input) {
      const owner = await actingUser();
      const { assembly, entries, collectionId } = parse(saveTracksInputSchema, input);
      return db.transaction(async (tx) => {
        // Serialize saves of one user, so concurrent saves cannot pass the limit together.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`saved_tracks:${owner}`}))`);
        const collection = collectionId && (await lockCollection(tx, owner, collectionId));
        if (collection && collection.assembly !== assembly)
          throw new CollectionsError(
            "ASSEMBLY_MISMATCH",
            `The collection is for ${collection.assembly}, not ${assembly}`,
          );
        const [{ saved }] = await tx
          .select({ saved: count() })
          .from(savedTracksTable)
          .where(eq(savedTracksTable.owner, owner));
        roomFor("You can save", maxSavedTracks, saved, entries.length);
        if (collection) {
          const held = (await trackIdsOf(tx, collection.id)).length;
          roomFor("A collection holds", maxCollectionTracks, held, entries.length);
        }
        const tracks = await tx
          .insert(savedTracksTable)
          .values(entries.map((entry) => ({ owner, assembly, entry })))
          .returning(savedTrackColumns);
        if (collection) {
          await insertTracks(
            tx,
            collection.id,
            tracks.map(({ id }) => id),
          );
          await touch(tx, collection.id);
        }
        return tracks;
      });
    },

    async deleteTracks(input) {
      const owner = await actingUser();
      const { ids } = parse(deleteTracksInputSchema, input);
      return db.transaction(async (tx) => {
        const deleted = await tx
          .delete(savedTracksTable)
          .where(and(eq(savedTracksTable.owner, owner), inArray(savedTracksTable.id, ids)))
          .returning({ id: savedTracksTable.id });
        const deletedIds = deleted.map(({ id }) => id);
        if (deletedIds.length > 0) {
          await tx
            .delete(collectionTracksTable)
            .where(
              and(
                inArray(collectionTracksTable.trackId, deletedIds),
                inArray(
                  collectionTracksTable.collectionId,
                  tx
                    .select({ id: collectionsTable.id })
                    .from(collectionsTable)
                    .where(eq(collectionsTable.owner, owner)),
                ),
              ),
            );
        }
        return deletedIds;
      });
    },

    async create(input) {
      const owner = await actingUser();
      const { assembly, name, trackIds = [] } = parse(createCollectionInputSchema, input);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`collections:${owner}`}))`);
        const [{ held }] = await tx
          .select({ held: count() })
          .from(collectionsTable)
          .where(eq(collectionsTable.owner, owner));
        roomFor("You can keep", maxCollections, held, 1);
        roomFor("A collection holds", maxCollectionTracks, 0, trackIds.length);
        await resolve(tx, owner, assembly, trackIds);
        const [row] = await tx
          .insert(collectionsTable)
          .values({ owner, assembly, name })
          .returning(collectionColumns);
        await insertTracks(tx, row.id, trackIds);
        return { ...row, trackIds };
      });
    },

    async rename(id, input) {
      const owner = await actingUser();
      const { name } = parse(renameCollectionInputSchema, input);
      return db.transaction(async (tx) => {
        await lockCollection(tx, owner, id);
        await tx.update(collectionsTable).set({ name }).where(eq(collectionsTable.id, id));
        return touch(tx, id);
      });
    },

    async remove(id) {
      const owner = await actingUser();
      if (!collectionIdSchema.safeParse(id).success) throw notFound();
      const removed = await db
        .delete(collectionsTable)
        .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner)))
        .returning({ id: collectionsTable.id });
      if (removed.length === 0) throw notFound();
    },

    async addTracks(id, input) {
      const owner = await actingUser();
      const { trackIds } = parse(collectionTracksInputSchema, input);
      return db.transaction(async (tx) => {
        const collection = await lockCollection(tx, owner, id);
        await resolve(tx, owner, collection.assembly, trackIds);
        const held = new Set(await trackIdsOf(tx, id));
        const added = trackIds.filter((trackId) => !held.has(trackId));
        roomFor("A collection holds", maxCollectionTracks, held.size, added.length);
        await insertTracks(tx, id, added);
        return {
          collection: await touch(tx, id),
          added,
          skipped: trackIds.filter((trackId) => held.has(trackId)),
        };
      });
    },

    async removeTracks(id, input) {
      const owner = await actingUser();
      const { trackIds } = parse(collectionTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockCollection(tx, owner, id);
        const removed = await tx
          .delete(collectionTracksTable)
          .where(
            and(
              eq(collectionTracksTable.collectionId, id),
              inArray(collectionTracksTable.trackId, trackIds),
            ),
          )
          .returning({ trackId: collectionTracksTable.trackId });
        const gone = new Set(removed.map(({ trackId }) => trackId));
        return {
          collection: await touch(tx, id),
          removed: trackIds.filter((trackId) => gone.has(trackId)),
        };
      });
    },

    async moveTracks(id, input) {
      const owner = await actingUser();
      const { to, trackIds } = parse(moveTracksInputSchema, input);
      if (to === id)
        throw new CollectionsError("INVALID_INPUT", "Tracks cannot move to the same collection");
      return db.transaction(async (tx) => {
        // Lock in a fixed order, so two moves in opposite directions cannot deadlock.
        const [first, second] = [id, to].sort();
        const locked = new Map([
          [first, await lockCollection(tx, owner, first)],
          [second, await lockCollection(tx, owner, second)],
        ]);
        const source = locked.get(id)!;
        const target = locked.get(to)!;
        if (source.assembly !== target.assembly)
          throw new CollectionsError(
            "ASSEMBLY_MISMATCH",
            `Tracks cannot move from a ${source.assembly} collection to a ${target.assembly} one`,
          );
        const inSource = new Set(await trackIdsOf(tx, id));
        const missing = trackIds.find((trackId) => !inSource.has(trackId));
        if (missing)
          throw new CollectionsError(
            "TRACK_NOT_FOUND",
            `Track ${missing} is not in ${source.name}`,
          );
        const inTarget = new Set(await trackIdsOf(tx, to));
        const adding = trackIds.filter((trackId) => !inTarget.has(trackId));
        roomFor("A collection holds", maxCollectionTracks, inTarget.size, adding.length);
        await insertTracks(tx, to, adding);
        await tx
          .delete(collectionTracksTable)
          .where(
            and(
              eq(collectionTracksTable.collectionId, id),
              inArray(collectionTracksTable.trackId, trackIds),
            ),
          );
        return { from: await touch(tx, id), to: await touch(tx, to), moved: trackIds };
      });
    },

    async resolveTracks(assembly, ids) {
      const owner = await actingUser();
      return resolve(db, owner, assembly, ids);
    },
  };
}
