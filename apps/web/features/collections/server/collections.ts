import "server-only";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type { Identity } from "../../account/server/identity";
import { findLibraryTracks } from "../library";
import {
  CollectionsError,
  addTracksInputSchema,
  collectionIdSchema,
  collectionTrackIdSchema,
  collectionTracksInputSchema,
  createCollectionInputSchema,
  defaultCollectionName,
  editTrackInputSchema,
  entryBytes,
  maxAccountTrackBytes,
  maxCollections,
  maxCollectionTracks,
  renameCollectionInputSchema,
  saveTracksInputSchema,
  transferTracksInputSchema,
} from "../schema";
import type {
  AddedTracks,
  AddTracksInput,
  Collection,
  CollectionsOverview,
  CollectionTrack,
  CreateCollectionInput,
  MovedTracks,
  NewTrack,
  RemovedTracks,
  SaveTracksInput,
  TrackEntry,
} from "../schema";
import { collectionTracksTable, collectionsTable } from "./table";

/**
 * The acting user's collections. Every operation resolves the user from the injected identity;
 * another user's collections are reported as not found. Collections hold their tracks by value:
 * adding or copying a track makes a new one, and editing a track changes only that one. Nothing
 * here reads or changes sessions.
 */
export type Collections = {
  /** The user's collections for one assembly, with their tracks, oldest first. */
  list: (assembly: string) => Promise<CollectionsOverview>;
  /** Create a collection, with tracks when given. */
  create: (input: CreateCollectionInput) => Promise<Collection>;
  rename: (id: string, input: { name: string }) => Promise<Collection>;
  /** Delete a collection and its tracks. */
  remove: (id: string) => Promise<void>;
  /** Add tracks to the end of a collection. */
  addTracks: (id: string, input: AddTracksInput) => Promise<AddedTracks>;
  /** Add tracks to the assembly's default collection, created on first use. */
  saveTracks: (input: SaveTracksInput) => Promise<AddedTracks>;
  /** Replace one track's entry. Its ID, place, and origin stay. */
  editTrack: (id: string, trackId: string, input: { entry: TrackEntry }) => Promise<Collection>;
  /** Delete tracks from a collection. Tracks it lacks are ignored. */
  removeTracks: (id: string, input: { trackIds: string[] }) => Promise<RemovedTracks>;
  /**
   * Copy tracks to the end of a collection of the same assembly, which may be the same one. The
   * copies get new IDs. Every track must be in the first collection.
   */
  copyTracks: (id: string, input: { to: string; trackIds: string[] }) => Promise<AddedTracks>;
  /**
   * Move tracks to the end of another collection of the same assembly, in one transaction. They
   * keep their IDs. Every track must be in the first collection.
   */
  moveTracks: (id: string, input: { to: string; trackIds: string[] }) => Promise<MovedTracks>;
};

type Transaction = Parameters<Parameters<NodePgDatabase["transaction"]>[0]>[0];
type Database = NodePgDatabase | Transaction;
type CollectionRow = Omit<Collection, "tracks">;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new CollectionsError("INVALID_INPUT", z.prettifyError(result.error));
  }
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
  origin: collectionTracksTable.origin,
};

function collectionTrack({
  id,
  entry,
  origin,
}: {
  id: string;
  entry: TrackEntry;
  origin: string | null;
}): CollectionTrack {
  return { id, entry, ...(origin !== null && { origin }) };
}

/**
 * The assembly of each Library track that new tracks name as their origin. Fails for an origin
 * the Library doesn't have. It reads Library files, so call it before taking any lock.
 */
async function findOrigins(tracks: readonly NewTrack[]): Promise<ReadonlyMap<string, string>> {
  const origins = [...new Set(tracks.flatMap(({ origin }) => origin ?? []))];
  const found = await findLibraryTracks(origins);
  return new Map(
    origins.map((origin) => {
      const library = found.get(origin);
      if (!library) {
        throw new CollectionsError("TRACK_NOT_FOUND", `No Library track found for ID ${origin}`);
      }
      return [origin, library.assembly];
    }),
  );
}

/** Fails unless every origin `findOrigins` found is a Library track for `assembly`. */
function checkOrigins(assembly: string, origins: ReadonlyMap<string, string>) {
  for (const [origin, library] of origins) {
    if (library !== assembly) {
      throw new CollectionsError(
        "ASSEMBLY_MISMATCH",
        `Library track ${origin} is for ${library}, not ${assembly}`,
      );
    }
  }
}

function roomFor(kind: string, limit: number, held: number, adding: number) {
  if (held + adding <= limit) {
    return;
  }
  throw new CollectionsError(
    "LIMIT",
    `${kind} at most ${limit}. ${held} leaves room for ${Math.max(0, limit - held)}, not ${adding}.`,
  );
}

export function createCollections({
  db,
  identity,
}: {
  db: NodePgDatabase;
  identity: Identity;
}): Collections {
  async function actingUser() {
    const userId = await identity.userId();
    if (!userId) {
      throw new CollectionsError("UNAUTHENTICATED", "Sign in to use collections");
    }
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
    if (!collectionIdSchema.safeParse(id).success) {
      throw notFound();
    }
    const [row] = await tx
      .select(collectionColumns)
      .from(collectionsTable)
      .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner)))
      .for("update");
    if (!row) {
      throw notFound();
    }
    return row;
  }

  async function tracksOf(tx: Database, collectionId: string) {
    const rows = await tx
      .select(trackColumns)
      .from(collectionTracksTable)
      .where(eq(collectionTracksTable.collectionId, collectionId))
      .orderBy(asc(collectionTracksTable.position));
    return rows.map(collectionTrack);
  }

  async function countTracks(tx: Database, collectionId: string) {
    const [{ held }] = await tx
      .select({ held: count() })
      .from(collectionTracksTable)
      .where(eq(collectionTracksTable.collectionId, collectionId));
    return held;
  }

  /**
   * Fails, undoing the transaction's writes, if they took the user's collections past the
   * account's track bytes. Call it after a write that may add bytes, under `lockOwner`.
   */
  async function checkAccountBytes(tx: Transaction, owner: string) {
    const [{ held }] = await tx
      .select({
        held: sql<number>`coalesce(sum(${collectionTracksTable.bytes}), 0)`.mapWith(Number),
      })
      .from(collectionTracksTable)
      .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
      .where(eq(collectionsTable.owner, owner));
    if (held <= maxAccountTrackBytes) {
      return;
    }
    throw new CollectionsError(
      "LIMIT",
      `Your collections hold at most ${maxAccountTrackBytes / 1_000_000} MB of tracks, and this would go over by ${Math.ceil((held - maxAccountTrackBytes) / 1000)} KB. Remove tracks to make room.`,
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
    tracks: readonly { id?: string; entry: TrackEntry; origin?: string | null }[],
  ) {
    if (tracks.length === 0) {
      return [];
    }
    // PostgreSQL numbers the rows of one insert in the order they are listed.
    const rows = await tx
      .insert(collectionTracksTable)
      .values(
        tracks.map(({ id, entry, origin }) => ({
          id,
          collectionId,
          entry,
          bytes: entryBytes(entry),
          origin: origin ?? null,
        })),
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
    origins: ReadonlyMap<string, string>,
  ) {
    checkOrigins(collection.assembly, origins);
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
    roomFor("You can keep", maxCollections, held, 1);
    const [row] = await tx
      .insert(collectionsTable)
      .values({ owner, ...values })
      .returning(collectionColumns);
    return row;
  }

  /** Locks both collections, in ID order so opposite transfers cannot deadlock. */
  async function lockPair(tx: Transaction, owner: string, id: string, to: string) {
    if (![id, to].every((each) => collectionIdSchema.safeParse(each).success)) {
      throw notFound();
    }
    const rows = await tx
      .select(collectionColumns)
      .from(collectionsTable)
      .where(and(inArray(collectionsTable.id, [id, to]), eq(collectionsTable.owner, owner)))
      .orderBy(asc(collectionsTable.id))
      .for("update");
    const source = rows.find((row) => row.id === id);
    const target = rows.find((row) => row.id === to);
    if (!source || !target) {
      throw notFound();
    }
    if (source.assembly !== target.assembly) {
      throw new CollectionsError(
        "ASSEMBLY_MISMATCH",
        `Tracks cannot go from a ${source.assembly} collection to a ${target.assembly} one`,
      );
    }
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
        ),
      )
      .orderBy(asc(collectionTracksTable.position));
    const found = new Set(rows.map(({ id }) => id));
    const missing = trackIds.find((trackId) => !found.has(trackId));
    if (missing) {
      throw new CollectionsError(
        "TRACK_NOT_FOUND",
        `Track ${missing} is not in ${collection.name}`,
      );
    }
    return rows;
  }

  return {
    async list(assembly) {
      const owner = await actingUser();
      const [collections, tracks] = await Promise.all([
        db
          .select(collectionColumns)
          .from(collectionsTable)
          .where(and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly)))
          .orderBy(asc(collectionsTable.createdAt), asc(collectionsTable.id)),
        db
          .select(trackColumns)
          .from(collectionTracksTable)
          .innerJoin(collectionsTable, eq(collectionsTable.id, collectionTracksTable.collectionId))
          .where(and(eq(collectionsTable.owner, owner), eq(collectionsTable.assembly, assembly)))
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
      checkOrigins(assembly, await findOrigins(tracks));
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
      if (!collectionIdSchema.safeParse(id).success) {
        throw notFound();
      }
      const removed = await db
        .delete(collectionsTable)
        .where(and(eq(collectionsTable.id, id), eq(collectionsTable.owner, owner)))
        .returning({ id: collectionsTable.id });
      if (removed.length === 0) {
        throw notFound();
      }
    },

    async addTracks(id, input) {
      const owner = await actingUser();
      const { tracks } = parse(addTracksInputSchema, input);
      const origins = await findOrigins(tracks);
      return db.transaction(async (tx) => {
        await lockOwner(tx, owner);
        return addTo(tx, owner, await lockCollection(tx, owner, id), tracks, origins);
      });
    },

    async saveTracks(input) {
      const owner = await actingUser();
      const { assembly, tracks } = parse(saveTracksInputSchema, input);
      const origins = await findOrigins(tracks);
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
            ),
          )
          .for("update");
        const collection =
          existing ??
          (await createRow(tx, owner, { assembly, name: defaultCollectionName, isDefault: true }));
        return addTo(tx, owner, collection, tracks, origins);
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
                ),
              )
              .returning({ id: collectionTracksTable.id })
          : [];
        if (edited.length === 0) {
          throw new CollectionsError(
            "TRACK_NOT_FOUND",
            `Track ${trackId} is not in ${collection.name}`,
          );
        }
        await checkAccountBytes(tx, owner);
        return touch(tx, id);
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
              inArray(collectionTracksTable.id, trackIds),
            ),
          )
          .returning({ id: collectionTracksTable.id });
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
          copies.map(({ entry, origin }) => ({ entry, origin })),
        );
        await checkAccountBytes(tx, owner);
        return { collection: await touch(tx, target.id), added };
      });
    },

    async moveTracks(id, input) {
      const owner = await actingUser();
      const { to, trackIds } = parse(transferTracksInputSchema, input);
      if (to === id) {
        throw new CollectionsError("INVALID_INPUT", "Tracks cannot move to the same collection");
      }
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
  };
}
