import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type { Identity } from "../../account/server/identity";
import { maxSessionTracks } from "../../browser/limits";
import { upgradePreviewBigWig } from "../../browser/snapshot";
import { assemblyDefinition, type AssemblyDefinition } from "../../browser/assemblyDefinitions";
import { entryFromTrack } from "../trackEntry";
import {
  CollectionsError,
  addTracksInputSchema,
  builtInNames,
  builtInSchema,
  collectionIdSchema,
  createCollectionInputSchema,
  editTracksInputSchema,
  entryBytes,
  maxAccountTrackBytes,
  maxCollections,
  removeTracksInputSchema,
  renameCollectionInputSchema,
  reorderTracksInputSchema,
  storedEntrySchema,
  trackLimit,
  transferTracksInputSchema,
  trashDays,
  trashItemsInputSchema,
  undoReplaceInputSchema,
  type AddedTracks,
  type AddTracksInput,
  type BuiltIn,
  type Collection,
  type CollectionsOverview,
  type CollectionTrack,
  type CreateCollectionInput,
  type EmptiedTrash,
  type MovedTracks,
  type NewTrack,
  type RemovedTracks,
  type ReorderTracksInput,
  type ReplacedTracks,
  type Restored,
  type TrackEdit,
  type TrackEntry,
  type Trash,
  type TrashItemsInput,
  type UndoReplaceInput,
} from "../schema";
import { applyTrackChange } from "../trackChanges";
import { placeTracks } from "../trackOrder";
import { collectionTracksTable, collectionsTable } from "./table";

/**
 * The acting user's collections. Every operation resolves the user from the injected identity;
 * another user's collections are reported as not found. Collections hold their tracks by value:
 * adding or copying a track makes a new one, and editing a track changes only that one. Deleting
 * a collection or removing tracks puts them in Recently deleted, where they still count toward
 * the account's limits, until they're restored, deleted forever, or purged after `trashDays`;
 * every other operation acts only on what isn't deleted. The built-in collections, My custom
 * tracks and Default tracks, can't be renamed or deleted. Nothing here reads or changes sessions.
 */
export type Collections = {
  /**
   * The user's collections for one assembly, with their tracks, oldest first. The first listing
   * makes the built-in ones, for an assembly the app supports.
   */
  list(assembly: string): Promise<CollectionsOverview>;
  /** Resolve a direct link without listing another assembly or creating built-in collections. */
  assemblyOf(id: string): Promise<{ assembly: string }>;
  /** Create a collection, with tracks when given. */
  create(input: CreateCollectionInput): Promise<Collection>;
  rename(id: string, input: { name: string }): Promise<Collection>;
  /** Move a collection, with its tracks, to Recently deleted. */
  remove(id: string): Promise<void>;
  /** Add tracks to the end of a collection. */
  addTracks(id: string, input: AddTracksInput): Promise<AddedTracks>;
  /**
   * Add tracks to a collection in place of those it holds, which go to Recently deleted, in one
   * transaction.
   */
  replaceTracks(id: string, input: AddTracksInput): Promise<ReplacedTracks>;
  /**
   * Take back a replacement, in one transaction: delete for good the tracks it added and bring back
   * those it replaced. Ones no longer in the collection, or in Recently deleted, are ignored.
   */
  undoReplace(id: string, input: UndoReplaceInput): Promise<Collection>;
  /**
   * Change fields of tracks, in one transaction. Their other fields, IDs, and places stay. Every
   * track must be in the collection, and stay within the limits on one track.
   */
  editTracks(id: string, input: { edits: TrackEdit[] }): Promise<Collection>;
  /**
   * Put tracks together at a place in the collection's order. Ones it lacks are ignored, but the
   * track they go before must be in it. Tracks added later still go to the end.
   */
  reorderTracks(id: string, input: ReorderTracksInput): Promise<Collection>;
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
   * Bring deleted collections and tracks back where they were. A track comes back only into its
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

/**
 * A collection's name. The app names the built-in ones, whatever is stored: an app version from
 * before they had these names, sharing the database, stores others and lets users change them.
 */
const collectionName = sql<string>`case
  when ${collectionsTable.isDefault} then ${builtInNames.customTracks}
  when ${collectionsTable.startsSessions} then ${builtInNames.defaultTracks}
  else ${collectionsTable.name}
end`;
const collectionColumns = {
  id: collectionsTable.id,
  assembly: collectionsTable.assembly,
  name: collectionName,
  builtIn: sql<BuiltIn | null>`case
    when ${collectionsTable.isDefault} then 'customTracks'
    when ${collectionsTable.startsSessions} then 'defaultTracks'
  end`,
  createdAt: collectionsTable.createdAt,
  updatedAt: collectionsTable.updatedAt,
};
const isBuiltIn = or(collectionsTable.isDefault, collectionsTable.startsSessions)!;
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

/** Fails if `collection`, which holds `held` tracks, has no room for `adding` more. */
function roomForTracks(
  collection: Pick<Collection, "name" | "builtIn">,
  held: number,
  adding: number,
) {
  roomFor(
    `${collection.name} holds`,
    trackLimit(collection),
    held,
    adding,
    collection.builtIn === "defaultTracks"
      ? ` A new session holds ${maxSessionTracks} tracks, counting the ruler.`
      : "",
  );
}

/** Fails for a built-in collection, which can't be `changed`, such as deleted. */
function refuseBuiltIn({ name, builtIn }: CollectionRow, changed: string) {
  if (builtIn) throw new CollectionsError("INVALID_INPUT", `${name} can't be ${changed}.`);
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
    roomForTracks(collection, await countTracks(tx, collection.id), tracks.length);
    const added = await insertTracks(tx, collection.id, tracks);
    await checkAccountBytes(tx, owner);
    return { collection: await touch(tx, collection.id), added };
  }

  /** The user's collections for an assembly, oldest first. */
  async function listCollections(owner: string, assembly: string): Promise<Collection[]> {
    const mine = and(
      eq(collectionsTable.owner, owner),
      eq(collectionsTable.assembly, assembly),
      liveCollection,
    );
    const collections = await db
      .select(collectionColumns)
      .from(collectionsTable)
      .where(mine)
      .orderBy(asc(collectionsTable.createdAt), asc(collectionsTable.id));
    // After the collections, not with them: read together, the tracks could come from before a
    // collection was made with them, as Default tracks is, and it would list as empty.
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const tracks = await db
      .select(trackColumns)
      .from(collectionTracksTable)
      .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
      .where(and(mine, liveTrack))
      .orderBy(asc(collectionTracksTable.position));
    const held = Map.groupBy(tracks, ({ collectionId }) => collectionId);
    return collections.map((collection) => ({
      ...collection,
      tracks: (held.get(collection.id) ?? []).map(collectionTrack),
    }));
  }

  /**
   * Makes the built-in collections the user lacks for an assembly, in one transaction and without
   * `touch`, so `updatedAt` equals `createdAt` until a change. They're exempt from the account's
   * limits, or an account at one could never get them, and couldn't list its collections.
   */
  async function makeBuiltIns(owner: string, definition: AssemblyDefinition) {
    const assembly = definition.assembly.id;
    await db.transaction(async (tx) => {
      await lockOwner(tx, owner);
      // An app version from before Default tracks, sharing the database, can delete it, so this
      // also brings back what it deleted: the user can have only one of each.
      const held = await tx
        .update(collectionsTable)
        .set({ deletedAt: null })
        .where(
          and(
            eq(collectionsTable.owner, owner),
            eq(collectionsTable.assembly, assembly),
            isBuiltIn,
          ),
        )
        .returning(collectionColumns);
      const missing = builtInSchema.options.filter(
        (builtIn) => !held.some((collection) => collection.builtIn === builtIn),
      );
      if (missing.length === 0) return;
      const made = await tx
        .insert(collectionsTable)
        .values(
          missing.map((builtIn) => ({
            owner,
            assembly,
            name: builtInNames[builtIn],
            isDefault: builtIn === "customTracks",
            startsSessions: builtIn === "defaultTracks",
          })),
        )
        .returning(collectionColumns);
      const defaultTracks = made.find(({ builtIn }) => builtIn === "defaultTracks");
      if (defaultTracks)
        await insertTracks(
          tx,
          defaultTracks.id,
          definition.defaultTracks.map((track) => ({ entry: entryFromTrack(track) })),
        );
    });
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
    async assemblyOf(id) {
      const owner = await actingUser();
      if (!collectionIdSchema.safeParse(id).success) throw notFound();
      const [found] = await db
        .select({ assembly: collectionsTable.assembly })
        .from(collectionsTable)
        .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner), liveCollection));
      if (!found) throw notFound();
      return found;
    },

    async list(assembly) {
      const owner = await actingUser();
      const listed = await listCollections(owner, assembly);
      // Only for assemblies the app supports, as a request can name any and these count toward no
      // limit. Locks only when one is missing, so other listings stay cheap.
      const definition = assemblyDefinition(assembly);
      const complete =
        !definition ||
        builtInSchema.options.every((each) => listed.some(({ builtIn }) => builtIn === each));
      if (complete) return { collections: listed };
      await makeBuiltIns(owner, definition);
      return { collections: await listCollections(owner, assembly) };
    },

    async create(input) {
      const owner = await actingUser();
      const { assembly, name, tracks = [] } = parse(createCollectionInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const [{ held }] = await tx
          .select({ held: count() })
          .from(collectionsTable)
          .where(and(eq(collectionsTable.owner, owner), not(isBuiltIn)));
        roomFor("You can keep", maxCollections, held, 1, trashHint);
        const [row] = await tx
          .insert(collectionsTable)
          .values({ owner, assembly, name })
          .returning(collectionColumns);
        await insertTracks(tx, row.id, tracks);
        await checkAccountBytes(tx, owner);
        return { ...row, tracks: await tracksOf(tx, row.id) };
      });
    },

    async rename(id, input) {
      const owner = await actingUser();
      const { name } = parse(renameCollectionInputSchema, input);
      return db.transaction(async (tx) => {
        refuseBuiltIn(await lockCollection(tx, owner, id), "renamed");
        await tx.update(collectionsTable).set({ name }).where(eq(collectionsTable.id, id));
        return touch(tx, id);
      });
    },

    async remove(id) {
      const owner = await actingUser();
      if (!collectionIdSchema.safeParse(id).success) throw notFound();
      await db.transaction(async (tx) => {
        refuseBuiltIn(await lockCollection(tx, owner, id), "deleted");
        await tx
          .update(collectionsTable)
          .set({ deletedAt: sql`now()` })
          .where(eq(collectionsTable.id, id));
      });
    },

    async addTracks(id, input) {
      const owner = await actingUser();
      const { tracks } = parse(addTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        return addTo(tx, owner, await lockCollection(tx, owner, id), tracks);
      });
    },

    async replaceTracks(id, input) {
      const owner = await actingUser();
      const { tracks } = parse(addTracksInputSchema, input);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const collection = await lockCollection(tx, owner, id);
        const replaced = await tx
          .update(collectionTracksTable)
          .set({ deletedAt: sql`now()` })
          .where(and(eq(collectionTracksTable.collectionId, id), liveTrack))
          .returning({ id: collectionTracksTable.id });
        // After the old tracks leave, or they'd count toward the collection's limit.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const added = await addTo(tx, owner, collection, tracks);
        return { ...added, replaced: replaced.map((track) => track.id) };
      });
    },

    async undoReplace(id, input) {
      const owner = await actingUser();
      const { added, replaced } = parse(undoReplaceInputSchema, input);
      return db.transaction(async (tx) => {
        const collection = await lockCollection(tx, owner, id);
        const named = (trackIds: string[]) =>
          and(
            eq(collectionTracksTable.collectionId, id),
            inArray(collectionTracksTable.id, trackIds),
          );
        await tx.delete(collectionTracksTable).where(and(named(added), liveTrack));
        const held = await countTracks(tx, id);
        // Between the two, so `held` counts neither the new tracks nor the old ones.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const restored = await tx
          .update(collectionTracksTable)
          .set({ deletedAt: null })
          .where(and(named(replaced), isNotNull(collectionTracksTable.deletedAt)))
          .returning({ id: collectionTracksTable.id });
        roomForTracks(collection, held, restored.length);
        return touch(tx, id);
      });
    },

    async editTracks(id, input) {
      const owner = await actingUser();
      const { edits } = parse(editTracksInputSchema, input);
      const changes = new Map(edits.map(({ trackId, change }) => [trackId, change]));
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        const collection = await lockCollection(tx, owner, id);
        const tracks = await tracksIn(tx, collection, [...changes.keys()]);
        const edited = tracks.map((track) => {
          // The change was made to the track as the app shows it, so upgrade an older one first.
          const current = upgradePreviewBigWig(track.entry);
          const entry = parse(storedEntrySchema, applyTrackChange(current, changes.get(track.id)!));
          return { id: track.id, entry, bytes: entryBytes(entry) };
        });
        // One statement for every track, as a collection's hundreds would each take a round trip.
        await tx.execute(sql`
          update ${collectionTracksTable}
          set entry = edited.entry, bytes = edited.bytes
          from jsonb_to_recordset(${JSON.stringify(edited)}::jsonb)
            as edited(id uuid, entry jsonb, bytes integer)
          where ${collectionTracksTable.id} = edited.id
        `);
        await checkAccountBytes(tx, owner);
        return touch(tx, id);
      });
    },

    async reorderTracks(id, input) {
      const owner = await actingUser();
      const { trackIds, to } = parse(reorderTracksInputSchema, input);
      return db.transaction(async (tx) => {
        const collection = await lockCollection(tx, owner, id);
        const held = await tx
          .select({ id: collectionTracksTable.id, position: collectionTracksTable.position })
          .from(collectionTracksTable)
          .where(and(eq(collectionTracksTable.collectionId, id), liveTrack))
          .orderBy(asc(collectionTracksTable.position));
        const order = placeTracks(
          held.map((track) => track.id),
          trackIds,
          to,
        );
        if (!order)
          throw new CollectionsError(
            "TRACK_NOT_FOUND",
            `The track to put them before is no longer in ${collection.name}`,
          );
        // The numbers the tracks have, handed out again in the new order.
        const moved = order.flatMap((trackId, index) =>
          trackId === held[index].id ? [] : [{ id: trackId, position: held[index].position }],
        );
        // Unchanged, so not marked changed either.
        if (moved.length === 0) return { ...collection, tracks: await tracksOf(tx, id) };
        // One statement, as in `editTracks`.
        await tx.execute(sql`
          update ${collectionTracksTable}
          set position = moved.position
          from jsonb_to_recordset(${JSON.stringify(moved)}::jsonb)
            as moved(id uuid, position bigint)
          where ${collectionTracksTable.id} = moved.id
        `);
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
        roomForTracks(target, held, copies.length);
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
        roomForTracks(target, held, moving.length);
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
            name: collectionName,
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
            collectionName,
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
              .select({ id: collectionsTable.id })
              .from(collectionsTable)
              .where(
                and(
                  inArray(collectionsTable.id, collectionIds),
                  eq(collectionsTable.owner, owner),
                  isNotNull(collectionsTable.deletedAt),
                ),
              )
              .for("update")
          : [];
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
              .select(collectionColumns)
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
          for (const collection of locked)
            roomForTracks(
              collection,
              held.get(collection.id) ?? 0,
              byCollection.get(collection.id)!.length,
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
