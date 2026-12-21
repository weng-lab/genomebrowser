import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type { Identity } from "../../account/server/identity";
import {
  CollectionsError,
  addTracksInputSchema,
  collectionIdSchema,
  collectionTrackIdSchema,
  createCollectionInputSchema,
  defaultCollectionName,
  editTrackInputSchema,
  entryBytes,
  maxAccountTrackBytes,
  maxCollections,
  maxCollectionTracks,
  removeTracksInputSchema,
  renameCollectionInputSchema,
  saveTracksInputSchema,
  transferTracksInputSchema,
  trashDays,
  trashItemsInputSchema,
  type AddedTracks,
  type AddTracksInput,
  type Collection,
  type CollectionsOverview,
  type CollectionTrack,
  type CreateCollectionInput,
  type EmptiedTrash,
  type MovedTracks,
  type NewTrack,
  type RemovedTracks,
  type Restored,
  type SaveTracksInput,
  type TrackEntry,
  type Trash,
  type TrashItemsInput,
} from "../schema";
import { collectionTracksTable, collectionsTable } from "./table";

/**
 * The acting user's collections. Every operation resolves the user from the injected identity;
 * another user's collections are reported as not found. Collections hold their tracks by value:
 * adding or copying a track makes a new one, and editing a track changes only that one. Deleting
 * a collection or removing tracks puts them in Recently deleted, where they still count toward
 * the account's limits, until they're restored, deleted forever, or purged after `trashDays`;
 * every other operation acts only on what isn't deleted. Nothing here reads or changes sessions.
 */
export type Collections = {
  /** The user's collections for one assembly, with their tracks, oldest first. */
  list(assembly: string): Promise<CollectionsOverview>;
  /** Create a collection, with tracks when given. */
  create(input: CreateCollectionInput): Promise<Collection>;
  rename(id: string, input: { name: string }): Promise<Collection>;
  /** Move a collection, with its tracks, to Recently deleted. */
  remove(id: string): Promise<void>;
  /** Add tracks to the end of a collection. */
  addTracks(id: string, input: AddTracksInput): Promise<AddedTracks>;
  /** Add tracks to the assembly's default collection, created on first use. */
  saveTracks(input: SaveTracksInput): Promise<AddedTracks>;
  /** Replace one track's entry. Its ID and place stay. */
  editTrack(id: string, trackId: string, input: { entry: TrackEntry }): Promise<Collection>;
  /**
   * Move tracks of a collection to Recently deleted, or delete them for good with
   * `permanently`. Tracks it lacks are ignored.
   */
  removeTracks(
    id: string,
    input: { trackIds: string[]; permanently?: boolean },
  ): Promise<RemovedTracks>;
  /**
   * Copy tracks to the end of a collection of the same assembly, which may be the same one. The
   * copies get new IDs. Every track must be in the first collection.
   */
  copyTracks(id: string, input: { to: string; trackIds: string[] }): Promise<AddedTracks>;
  /**
   * Move tracks to the end of another collection of the same assembly, in one transaction. They
   * keep their IDs. Every track must be in the first collection.
   */
  moveTracks(id: string, input: { to: string; trackIds: string[] }): Promise<MovedTracks>;
  /** What the user deleted for one assembly and can still restore. */
  trash(assembly: string): Promise<Trash>;
  /**
   * Bring deleted collections and tracks back where they were. A deleted default collection comes
   * back as an ordinary one if the assembly has a default again. A track comes back only into its
   * collection, while that isn't deleted. Items not in Recently deleted are ignored.
   */
  restore(input: TrashItemsInput): Promise<Restored>;
  /** Delete collections and tracks in Recently deleted for good. Others are ignored. */
  deleteForever(input: TrashItemsInput): Promise<void>;
  /**
   * Delete for good everything in one assembly's Recently deleted, as one change. Returns how
   * many collections and tracks it listed: a deleted collection's tracks go with it uncounted.
   */
  emptyTrash(assembly: string): Promise<EmptiedTrash>;
};

/** Collections and tracks that aren't deleted. Every operation but the trash's reads only these. */
const liveCollection = isNull(collectionsTable.deletedAt);
const liveTrack = isNull(collectionTracksTable.deletedAt);

/**
 * Delete for good every user's collections and tracks deleted `trashDays` or more before `now`,
 * as a daily job does. Returns how many of each it deleted.
 */
export async function purgeCollectionsTrash(db: NodePgDatabase, now = new Date()) {
  const before = new Date(now.getTime() - trashDays * 24 * 60 * 60 * 1000);
  // One after the other: a collection's delete also deletes its tracks, so running both at once
  // could lock the same track rows in opposite orders and deadlock.
  const collections = await db
    .delete(collectionsTable)
    .where(lte(collectionsTable.deletedAt, before))
    .returning({ id: collectionsTable.id });
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const tracks = await db
    .delete(collectionTracksTable)
    .where(lte(collectionTracksTable.deletedAt, before))
    .returning({ id: collectionTracksTable.id });
  return { collections: collections.length, tracks: tracks.length };
}

type Transaction = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
type Database = NodePgDatabase | Transaction;
type CollectionRow = Omit<Collection, "tracks">;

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
  isDefault: collectionsTable.isDefault,
  createdAt: collectionsTable.createdAt,
  updatedAt: collectionsTable.updatedAt,
};
const trackColumns = {
  id: collectionTracksTable.id,
  collectionId: collectionTracksTable.collectionId,
  entry: collectionTracksTable.entry,
};

const collectionTrack = ({ id, entry }: { id: string; entry: TrackEntry }): CollectionTrack => ({
  id,
  entry,
});

function roomFor(kind: string, limit: number, held: number, adding: number, hint = "") {
  if (held + adding <= limit) return;
  throw new CollectionsError(
    "LIMIT",
    `${kind} at most ${limit}. ${held} leaves room for ${Math.max(0, limit - held)}, not ${adding}.${hint}`,
  );
}

const trashHint = " Collections in Recently deleted count until you delete them forever.";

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

  /**
   * Serializes the user's writes that create collections or add track bytes, so concurrent ones
   * cannot pass the limits. Taken before any collection lock, so locks always come in one order.
   */
  async function lockOwner(tx: Transaction, owner: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`collections:${owner}`}))`);
  }

  /** The user's collection, locked until the transaction ends so edits to it run one at a time. */
  async function lockCollection(tx: Transaction, owner: string, id: string) {
    if (!collectionIdSchema.safeParse(id).success) throw notFound();
    const [row] = await tx
      .select(collectionColumns)
      .from(collectionsTable)
      .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner), liveCollection))
      .for("update");
    if (!row) throw notFound();
    return row;
  }

  async function tracksOf(tx: Database, collectionId: string) {
    const rows = await tx
      .select(trackColumns)
      .from(collectionTracksTable)
      .where(and(eq(collectionTracksTable.collectionId, collectionId), liveTrack))
      .orderBy(asc(collectionTracksTable.position));
    return rows.map(collectionTrack);
  }

  async function countTracks(tx: Database, collectionId: string) {
    const [{ held }] = await tx
      .select({ held: count() })
      .from(collectionTracksTable)
      .where(and(eq(collectionTracksTable.collectionId, collectionId), liveTrack));
    return held;
  }

  /**
   * Fails, undoing the transaction's writes, if they took the user's collections past the
   * account's track bytes, deleted ones included. Call it after a write that may add bytes,
   * under `lockOwner`.
   */
  async function checkAccountBytes(tx: Transaction, owner: string) {
    const [{ held }] = await tx
      .select({
        held: sql<number>`coalesce(sum(${collectionTracksTable.bytes}), 0)`.mapWith(Number),
      })
      .from(collectionTracksTable)
      .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
      .where(eq(collectionsTable.owner, owner));
    if (held <= maxAccountTrackBytes) return;
    throw new CollectionsError(
      "LIMIT",
      `Your collections hold at most ${maxAccountTrackBytes / 1_000_000} MB of tracks, and this would go over by ${Math.ceil((held - maxAccountTrackBytes) / 1000)} KB. Remove tracks, then delete them forever from Recently deleted, to make room.`,
    );
  }

  /** Marks the collection changed and returns it with its tracks. */
  async function touch(tx: Transaction, id: string): Promise<Collection> {
    const [row] = await tx
      .update(collectionsTable)
      .set({ updatedAt: sql`now()` })
      .where(eq(collectionsTable.id, id))
      .returning(collectionColumns);
    return { ...row, tracks: await tracksOf(tx, id) };
  }

  /** Inserts tracks at the end of a collection, in order, and returns their IDs in that order. */
  async function insertTracks(
    tx: Transaction,
    collectionId: string,
    tracks: readonly { id?: string; entry: TrackEntry }[],
  ) {
    if (tracks.length === 0) return [];
    // PostgreSQL numbers the rows of one insert in the order they are listed.
    const rows = await tx
      .insert(collectionTracksTable)
      .values(
        tracks.map(({ id, entry }) => ({ id, collectionId, entry, bytes: entryBytes(entry) })),
      )
      .returning({ id: collectionTracksTable.id, position: collectionTracksTable.position });
    return rows.toSorted((a, b) => a.position - b.position).map(({ id }) => id);
  }

  /** Adds tracks to the user's collection. Call it under `lockOwner`. */
  async function addTo(
    tx: Transaction,
    owner: string,
    collection: CollectionRow,
    tracks: readonly NewTrack[],
  ) {
    const held = await countTracks(tx, collection.id);
    roomFor("A collection holds", maxCollectionTracks, held, tracks.length);
    const added = await insertTracks(tx, collection.id, tracks);
    await checkAccountBytes(tx, owner);
    return { collection: await touch(tx, collection.id), added };
  }

  async function createRow(
    tx: Transaction,
    owner: string,
    values: { assembly: string; name: string; isDefault?: boolean },
  ) {
    const [{ held }] = await tx
      .select({ held: count() })
      .from(collectionsTable)
      .where(eq(collectionsTable.owner, owner));
    roomFor("You can keep", maxCollections, held, 1, trashHint);
    const [row] = await tx
      .insert(collectionsTable)
      .values({ owner, ...values })
      .returning(collectionColumns);
    return row;
  }

  /** Locks both collections, in ID order so opposite transfers cannot deadlock. */
  async function lockPair(tx: Transaction, owner: string, id: string, to: string) {
    if (![id, to].every((each) => collectionIdSchema.safeParse(each).success)) throw notFound();
    const rows = await tx
      .select(collectionColumns)
      .from(collectionsTable)
      .where(
        and(
          inArray(collectionsTable.id, [id, to]),
          eq(collectionsTable.owner, owner),
          liveCollection,
        ),
      )
      .orderBy(asc(collectionsTable.id))
      .for("update");
    const source = rows.find((row) => row.id === id);
    const target = rows.find((row) => row.id === to);
    if (!source || !target) throw notFound();
    if (source.assembly !== target.assembly)
      throw new CollectionsError(
        "ASSEMBLY_MISMATCH",
        `Tracks cannot go from a ${source.assembly} collection to a ${target.assembly} one`,
      );
    return { source, target };
  }

  /** The collection's tracks of the given IDs, in its order. Fails if any is missing. */
  async function tracksIn(tx: Transaction, collection: CollectionRow, trackIds: string[]) {
    const rows = await tx
      .select(trackColumns)
      .from(collectionTracksTable)
      .where(
        and(
          eq(collectionTracksTable.collectionId, collection.id),
          inArray(collectionTracksTable.id, trackIds),
          liveTrack,
        ),
      )
      .orderBy(asc(collectionTracksTable.position));
    const found = new Set(rows.map(({ id }) => id));
    const missing = trackIds.find((trackId) => !found.has(trackId));
    if (missing)
      throw new CollectionsError(
        "TRACK_NOT_FOUND",
        `Track ${missing} is not in ${collection.name}`,
      );
    return rows;
  }

  return {
    async list(assembly) {
      const owner = await actingUser();
      const [collections, tracks] = await Promise.all([
        db
          .select(collectionColumns)
          .from(collectionsTable)
          .where(
            and(
              eq(collectionsTable.owner, owner),
              eq(collectionsTable.assembly, assembly),
              liveCollection,
            ),
          )
          .orderBy(asc(collectionsTable.createdAt), asc(collectionsTable.id)),
        db
          .select(trackColumns)
          .from(collectionTracksTable)
          .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
          .where(
            and(
              eq(collectionsTable.owner, owner),
              eq(collectionsTable.assembly, assembly),
              liveCollection,
              liveTrack,
            ),
          )
          .orderBy(asc(collectionTracksTable.position)),
      ]);
      const held = Map.groupBy(tracks, ({ collectionId }) => collectionId);
      return {
        collections: collections.map((collection) => ({
          ...collection,
          tracks: (held.get(collection.id) ?? []).map(collectionTrack),
        })),
      };
    },

    async create(input) {
      const owner = await actingUser();
      const { assembly, name, tracks = [] } = parse(createCollectionInputSchema, input);
      roomFor("A collection holds", maxCollectionTracks, 0, tracks.length);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const row = await createRow(tx, owner, { assembly, name });
        await insertTracks(tx, row.id, tracks);
        await checkAccountBytes(tx, owner);
        return { ...row, tracks: await tracksOf(tx, row.id) };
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
        .update(collectionsTable)
        .set({ deletedAt: sql`now()` })
        .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner), liveCollection))
        .returning({ id: collectionsTable.id });
      if (removed.length === 0) throw notFound();
    },

    async addTracks(id, input) {
      const owner = await actingUser();
      const { tracks } = parse(addTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        return addTo(tx, owner, await lockCollection(tx, owner, id), tracks);
      });
    },

    async saveTracks(input) {
      const owner = await actingUser();
      const { assembly, tracks } = parse(saveTracksInputSchema, input);
      return db.transaction(async (tx) => {
        // Serialized with creations, so concurrent saves create one default collection.
        await lockOwner(tx, owner);
        const [existing] = await tx
          .select(collectionColumns)
          .from(collectionsTable)
          .where(
            and(
              eq(collectionsTable.owner, owner),
              eq(collectionsTable.assembly, assembly),
              eq(collectionsTable.isDefault, true),
              liveCollection,
            ),
          )
          .for("update");
        const collection =
          existing ??
          (await createRow(tx, owner, { assembly, name: defaultCollectionName, isDefault: true }));
        return addTo(tx, owner, collection, tracks);
      });
    },

    async editTrack(id, trackId, input) {
      const owner = await actingUser();
      const { entry } = parse(editTrackInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const collection = await lockCollection(tx, owner, id);
        const edited = collectionTrackIdSchema.safeParse(trackId).success
          ? await tx
              .update(collectionTracksTable)
              .set({ entry, bytes: entryBytes(entry) })
              .where(
                and(
                  eq(collectionTracksTable.id, trackId),
                  eq(collectionTracksTable.collectionId, id),
                  liveTrack,
                ),
              )
              .returning({ id: collectionTracksTable.id })
          : [];
        if (edited.length === 0)
          throw new CollectionsError(
            "TRACK_NOT_FOUND",
            `Track ${trackId} is not in ${collection.name}`,
          );
        await checkAccountBytes(tx, owner);
        return touch(tx, id);
      });
    },

    async removeTracks(id, input) {
      const owner = await actingUser();
      const { trackIds, permanently } = parse(removeTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockCollection(tx, owner, id);
        const named = and(
          eq(collectionTracksTable.collectionId, id),
          inArray(collectionTracksTable.id, trackIds),
          liveTrack,
        );
        const returning = { id: collectionTracksTable.id };
        const removed = permanently
          ? await tx.delete(collectionTracksTable).where(named).returning(returning)
          : await tx
              .update(collectionTracksTable)
              .set({ deletedAt: sql`now()` })
              .where(named)
              .returning(returning);
        const gone = new Set(removed.map((track) => track.id));
        return {
          collection: await touch(tx, id),
          removed: trackIds.filter((trackId) => gone.has(trackId)),
        };
      });
    },

    async copyTracks(id, input) {
      const owner = await actingUser();
      const { to, trackIds } = parse(transferTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const { source, target } = await lockPair(tx, owner, id, to);
        const [copies, held] = await Promise.all([
          tracksIn(tx, source, trackIds),
          countTracks(tx, target.id),
        ]);
        roomFor("A collection holds", maxCollectionTracks, held, copies.length);
        const added = await insertTracks(
          tx,
          target.id,
          copies.map(({ entry }) => ({ entry })),
        );
        await checkAccountBytes(tx, owner);
        return { collection: await touch(tx, target.id), added };
      });
    },

    async moveTracks(id, input) {
      const owner = await actingUser();
      const { to, trackIds } = parse(transferTracksInputSchema, input);
      if (to === id)
        throw new CollectionsError("INVALID_INPUT", "Tracks cannot move to the same collection");
      return db.transaction(async (tx) => {
        const { source, target } = await lockPair(tx, owner, id, to);
        const [moving, held] = await Promise.all([
          tracksIn(tx, source, trackIds),
          countTracks(tx, target.id),
        ]);
        roomFor("A collection holds", maxCollectionTracks, held, moving.length);
        const moved = moving.map((track) => track.id);
        // Reinsert under the same IDs, so they join the end of the target in their order.
        await tx.delete(collectionTracksTable).where(inArray(collectionTracksTable.id, moved));
        await insertTracks(tx, target.id, moving);
        return { from: await touch(tx, source.id), to: await touch(tx, target.id), moved };
      });
    },
    async trash(assembly) {
      const owner = await actingUser();
      const mine = and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly));
      const [collections, tracks] = await Promise.all([
        db
          .select({
            id: collectionsTable.id,
            name: collectionsTable.name,
            isDefault: collectionsTable.isDefault,
            deletedAt: collectionsTable.deletedAt,
            // The tracks that come back with it, not those removed on their own before. Written
            // out, as Drizzle leaves the outer column unqualified inside a subquery.
            trackCount: sql<number>`(
              select count(*) from collection_tracks
              where collection_tracks.collection_id = collections.id
                and collection_tracks.deleted_at is null
            )`.mapWith(Number),
          })
          .from(collectionsTable)
          .where(and(mine, isNotNull(collectionsTable.deletedAt)))
          .orderBy(desc(collectionsTable.deletedAt)),
        db
          .select({
            id: collectionTracksTable.id,
            collectionId: collectionTracksTable.collectionId,
            collectionName: collectionsTable.name,
            entry: collectionTracksTable.entry,
            deletedAt: collectionTracksTable.deletedAt,
          })
          .from(collectionTracksTable)
          .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
          .where(and(mine, liveCollection, isNotNull(collectionTracksTable.deletedAt)))
          .orderBy(desc(collectionTracksTable.deletedAt), asc(collectionTracksTable.position)),
      ]);
      return {
        collections: collections.map(({ deletedAt, ...rest }) => ({
          ...rest,
          deletedAt: deletedAt!,
        })),
        tracks: tracks.map(({ deletedAt, ...rest }) => ({ ...rest, deletedAt: deletedAt! })),
      };
    },

    async restore(input) {
      const owner = await actingUser();
      const { collectionIds, trackIds } = parse(trashItemsInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const restoring = collectionIds.length
          ? await tx
              .select(collectionColumns)
              .from(collectionsTable)
              .where(
                and(
                  inArray(collectionsTable.id, collectionIds),
                  eq(collectionsTable.owner, owner),
                  isNotNull(collectionsTable.deletedAt),
                ),
              )
              .orderBy(asc(collectionsTable.createdAt))
              .for("update")
          : [];
        // A default comes back as the default only while its assembly has none.
        const defaults = new Set(
          (
            await tx
              .select({ assembly: collectionsTable.assembly })
              .from(collectionsTable)
              .where(
                and(
                  eq(collectionsTable.owner, owner),
                  eq(collectionsTable.isDefault, true),
                  liveCollection,
                ),
              )
          ).map(({ assembly }) => assembly),
        );
        const demoted = restoring.flatMap(({ id, assembly, isDefault }) => {
          if (!isDefault) return [];
          if (!defaults.has(assembly)) {
            defaults.add(assembly);
            return [];
          }
          return [id];
        });
        // Demoted first, while still deleted, so the one-default index never sees two.
        if (demoted.length)
          await tx
            .update(collectionsTable)
            .set({ isDefault: false })
            .where(inArray(collectionsTable.id, demoted));
        if (restoring.length)
          await tx
            .update(collectionsTable)
            .set({ deletedAt: null })
            .where(
              inArray(
                collectionsTable.id,
                restoring.map(({ id }) => id),
              ),
            );
        const tracks = trackIds.length
          ? await tx
              .select({
                id: collectionTracksTable.id,
                collectionId: collectionTracksTable.collectionId,
              })
              .from(collectionTracksTable)
              .innerJoin(
                collectionsTable,
                eq(collectionsTable.id, collectionTracksTable.collectionId),
              )
              .where(
                and(
                  inArray(collectionTracksTable.id, trackIds),
                  eq(collectionsTable.owner, owner),
                  liveCollection,
                  isNotNull(collectionTracksTable.deletedAt),
                ),
              )
          : [];
        const byCollection = Map.groupBy(tracks, ({ collectionId }) => collectionId);
        if (byCollection.size > 0) {
          // Each collection holds its limit of live tracks, which the restored ones join.
          const ids = [...byCollection.keys()];
          const [locked, counts] = await Promise.all([
            tx
              .select({ id: collectionsTable.id, name: collectionsTable.name })
              .from(collectionsTable)
              .where(inArray(collectionsTable.id, ids))
              .orderBy(asc(collectionsTable.id))
              .for("update"),
            tx
              .select({ id: collectionTracksTable.collectionId, held: count() })
              .from(collectionTracksTable)
              .where(and(inArray(collectionTracksTable.collectionId, ids), liveTrack))
              .groupBy(collectionTracksTable.collectionId),
          ]);
          const held = new Map(counts.map(({ id, held }) => [id, held]));
          for (const { id, name } of locked)
            roomFor(
              `${name} holds`,
              maxCollectionTracks,
              held.get(id) ?? 0,
              byCollection.get(id)!.length,
            );
          await tx
            .update(collectionTracksTable)
            .set({ deletedAt: null })
            .where(
              inArray(
                collectionTracksTable.id,
                tracks.map(({ id }) => id),
              ),
            );
        }
        const touched = [...new Set([...restoring.map(({ id }) => id), ...byCollection.keys()])];
        return { collections: await Promise.all(touched.map((id) => touch(tx, id))) };
      });
    },

    async deleteForever(input) {
      const owner = await actingUser();
      const { collectionIds, trackIds } = parse(trashItemsInputSchema, input);
      await db.transaction(async (tx) => {
        if (collectionIds.length)
          await tx
            .delete(collectionsTable)
            .where(
              and(
                inArray(collectionsTable.id, collectionIds),
                eq(collectionsTable.owner, owner),
                isNotNull(collectionsTable.deletedAt),
              ),
            );
        if (trackIds.length)
          await tx
            .delete(collectionTracksTable)
            .where(
              and(
                inArray(collectionTracksTable.id, trackIds),
                isNotNull(collectionTracksTable.deletedAt),
                inArray(
                  collectionTracksTable.collectionId,
                  tx
                    .select({ id: collectionsTable.id })
                    .from(collectionsTable)
                    .where(eq(collectionsTable.owner, owner)),
                ),
              ),
            );
      });
    },

    async emptyTrash(assembly) {
      const owner = await actingUser();
      const mine = and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly));
      return db.transaction(async (tx) => {
        const [tracks, collections] = await Promise.all([
          // The tracks Recently deleted lists: removed on their own from collections still there.
          tx
            .delete(collectionTracksTable)
            .where(
              and(
                isNotNull(collectionTracksTable.deletedAt),
                inArray(
                  collectionTracksTable.collectionId,
                  tx
                    .select({ id: collectionsTable.id })
                    .from(collectionsTable)
                    .where(and(mine, liveCollection)),
                ),
              ),
            )
            .returning({ id: collectionTracksTable.id }),
          tx
            .delete(collectionsTable)
            .where(and(mine, isNotNull(collectionsTable.deletedAt)))
            .returning({ id: collectionsTable.id }),
        ]);
        return { collections: collections.length, tracks: tracks.length };
      });
    },
  };
}
