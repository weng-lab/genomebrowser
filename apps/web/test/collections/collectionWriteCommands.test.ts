import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runAccountCommand, type AnyAccountCommand } from "../../platform/commands";
import { createStores } from "../../features/browser/assemblies";
import type { BrowserSnapshot } from "../../features/browser/snapshot";
import type { CollectionsAccountApp } from "../../features/collections/commands";
import { copyCollectionTracks } from "../../features/collections/commands/copyCollectionTracks";
import { createCollection } from "../../features/collections/commands/createCollection";
import { deleteCollections } from "../../features/collections/commands/deleteCollections";
import { listRecentlyDeleted } from "../../features/collections/commands/listRecentlyDeleted";
import { removeCollectionTracks } from "../../features/collections/commands/removeCollectionTracks";
import { restoreRecentlyDeleted } from "../../features/collections/commands/restoreRecentlyDeleted";
import { moveCollectionTracks } from "../../features/collections/commands/moveCollectionTracks";
import { renameCollection } from "../../features/collections/commands/renameCollection";
import { saveSessionTracks } from "../../features/collections/commands/saveSessionTracks";
import { readLibraryCollection } from "../../features/collections/library";
import { builtInSchema, type BuiltIn, type TrackEntry } from "../../features/collections/schema";
import { entryFromTrack } from "../../features/collections/trackEntry";
import { createCollectionsAccountApp } from "../../features/collections/server/commandApp";
import { createCollections } from "../../features/collections/server/collections";
import { collectionTracksTable, collectionsTable } from "../../features/collections/server/table";
import { snapshot } from "../../features/sessions/storeSnapshot";
import { createTestDatabase, testServerUrl } from "../sessionFixtures";

// The commands change the user's collections in real PostgreSQL through the account app the
// server builds for an agent; only telling the session's tabs is a spy.

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: NodePgDatabase;
const signal = new AbortController().signal;

const collectionsOf = (userId: string) =>
  createCollections({ db, identity: { userId: async () => userId } });

/** The session the agent works in: hg38's starting tracks, the ruler first, for `assembly`. */
function starting(assembly = "hg38"): BrowserSnapshot {
  const session = snapshot(createStores("hg38")!);
  return { ...session, browser: { ...session.browser, assembly } };
}

function accountApp({
  session = starting(),
  userId = "user_alice",
  signal,
}: { session?: BrowserSnapshot; userId?: string; signal?: AbortSignal } = {}) {
  const changed = vi.fn(async () => {});
  const collections = collectionsOf(userId);
  const list = vi.spyOn(collections, "list");
  const app: CollectionsAccountApp = createCollectionsAccountApp({
    collections,
    session,
    changed,
    signal,
  });
  return { app, changed, list };
}

function run(
  command: AnyAccountCommand<CollectionsAccountApp>,
  app: CollectionsAccountApp,
  params: object,
) {
  return runAccountCommand(command, app, params, signal);
}

const entry = (title: string): TrackEntry => ({
  type: "bigwig",
  base: { title, display: "full", height: 50, color: "#06da93" },
  config: { url: `https://data.example.test/${encodeURIComponent(title)}.bigWig` },
  metadata: { Assay: "DNase-seq" },
});

/** A collection of the user's with tracks of these titles. */
const made = (name: string, titles: string[], userId = "user_alice", assembly = "hg38") =>
  collectionsOf(userId).create({
    assembly,
    name,
    ...(titles.length > 0 && { tracks: titles.map((title) => ({ entry: entry(title) })) }),
  });

/** The user's collections but the built-in ones, which every listing includes. */
const listed = async (userId = "user_alice", assembly = "hg38") =>
  (await collectionsOf(userId).list(assembly)).collections
    .filter(({ builtIn }) => builtIn === null)
    .map(({ name, tracks }) => ({
      name,
      titles: tracks.map(({ entry }) => entry.base.title),
    }));

const builtInOf = async (which: BuiltIn) =>
  (await collectionsOf("user_alice").list("hg38")).collections.find(
    ({ builtIn }) => builtIn === which,
  )!;

describe.skipIf(!testServerUrl)("collection write commands", () => {
  beforeAll(async () => {
    database = await createTestDatabase();
    db = database.connect();
  });

  afterAll(async () => {
    await database?.drop();
  });

  beforeEach(async () => {
    await db.delete(collectionTracksTable);
    await db.delete(collectionsTable);
  });

  describe("save_session_tracks", () => {
    it("saves every session track with a file to My custom tracks, even on the account's first use, and tells the tabs", async () => {
      const session = starting();
      const { app, changed } = accountApp({ session });

      const result = await run(saveSessionTracks, app, {});

      const [, genes, ccres] = session.tracks;
      expect(result).toEqual({
        ok: true,
        value: {
          collection: {
            id: expect.any(String),
            name: "My custom tracks",
            trackCount: 2,
            builtIn: "customTracks",
          },
          // The ruler shows no file, so it's left out.
          saved: [
            {
              id: expect.any(String),
              sessionTrackId: genes.base.id,
              title: genes.base.title,
              type: genes.type,
            },
            {
              id: expect.any(String),
              sessionTrackId: ccres.base.id,
              title: ccres.base.title,
              type: ccres.type,
            },
          ],
        },
      });
      expect((await builtInOf("customTracks")).tracks).toEqual(
        (result.ok ? (result.value as { saved: { id: string }[] }).saved : []).map(
          ({ id }, index) => ({
            id,
            entry: entryFromTrack([genes, ccres][index]),
          }),
        ),
      );
      expect(changed).toHaveBeenCalledOnce();
    });

    it("saves the named tracks, in the order given, to a collection of the user's or a new one", async () => {
      const session = starting();
      const [, genes, ccres] = session.tracks;
      const study = await made("Study", ["Liver"]);
      const { app, changed } = accountApp({ session });

      expect(
        await run(saveSessionTracks, app, {
          sessionTrackIds: [ccres.base.id, genes.base.id],
          collectionId: study.id,
        }),
      ).toMatchObject({
        ok: true,
        value: { collection: { id: study.id, name: "Study", trackCount: 3 } },
      });
      expect(
        await run(saveSessionTracks, app, {
          sessionTrackIds: [genes.base.id],
          newCollectionName: "Genes",
        }),
      ).toMatchObject({ ok: true, value: { collection: { name: "Genes", trackCount: 1 } } });

      expect(await listed()).toEqual([
        { name: "Study", titles: ["Liver", ccres.base.title, genes.base.title] },
        { name: "Genes", titles: [genes.base.title] },
      ]);
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it("saves nothing, and tells no tab, for unknown or fileless tracks, two destinations, or a collection that isn't the user's", async () => {
      const session = starting();
      const [ruler, genes] = session.tracks;
      const bobs = await made("Bob's", ["Kidney"], "user_bob");
      const mouse = await made("Mouse", ["Cortex"], "user_alice", "mm10");
      const study = await made("Study", []);
      const { app, changed } = accountApp({ session });
      const save = (params: object) => run(saveSessionTracks, app, params);

      expect(await save({ sessionTrackIds: [genes.base.id, "nowhere", "nowhere"] })).toEqual({
        ok: false,
        code: "TRACK_NOT_FOUND",
        error: "The session has no track with the ID nowhere. Use IDs from list_tracks.",
      });
      expect(await save({ sessionTrackIds: [ruler.base.id, genes.base.id] })).toEqual({
        ok: false,
        code: "NO_FILE",
        error: "Coordinates shows no file, so can't be saved to a collection.",
      });
      expect(await save({ collectionId: study.id, newCollectionName: "Both" })).toMatchObject({
        ok: false,
        code: "INVALID_PARAMS",
      });
      // The Library's, another user's, and one of another assembly than the session's.
      for (const collectionId of ["gencode-genes", bobs.id, mouse.id])
        expect(await save({ collectionId })).toEqual({
          ok: false,
          code: "NOT_FOUND",
          error: `No hg38 collection of the user's has the ID ${collectionId}. Use the ID of one of the user's collections from list_collections; Library collections can't be changed.`,
        });

      expect(await listed()).toEqual([{ name: "Study", titles: [] }]);
      expect(await listed("user_bob")).toEqual([{ name: "Bob's", titles: ["Kidney"] }]);
      expect(changed).not.toHaveBeenCalled();
    });
  });

  describe("copy_collection_tracks", () => {
    it("copies the user's and Library tracks together, in the order given, to a new collection", async () => {
      const study = await made("Study", ["Liver", "Kidney"]);
      const { app, changed } = accountApp();
      const library = await readLibraryCollection("gencode-genes");
      const gencode40 = library.tracks.find(
        ({ id }) => id === "gencode-genes::gencode-40-comprehensive",
      )!;

      const result = await run(copyCollectionTracks, app, {
        trackIds: [gencode40.id, study.tracks[1].id],
        newCollectionName: "Mixed",
      });

      expect(result).toEqual({
        ok: true,
        value: {
          collection: { id: expect.any(String), name: "Mixed", trackCount: 2 },
          copied: [
            {
              id: expect.any(String),
              from: gencode40.id,
              title: "GENCODE 40 comprehensive",
              type: "gene",
            },
            { id: expect.any(String), from: study.tracks[1].id, title: "Kidney", type: "bigwig" },
          ],
        },
      });
      const mixed = (await collectionsOf("user_alice").list("hg38")).collections.find(
        ({ name }) => name === "Mixed",
      )!;
      // Copies: new IDs, the same entries.
      expect(mixed.tracks.map(({ entry }) => entry)).toEqual([
        gencode40.entry,
        study.tracks[1].entry,
      ]);
      expect(mixed.tracks.map(({ id }) => id)).not.toContain(study.tracks[1].id);
      // The original stays.
      expect(await listed()).toContainEqual({
        name: "Study",
        titles: ["Liver", "Kidney"],
      });
      expect(changed).toHaveBeenCalledOnce();
    });

    it("copies to My custom tracks when none is named, to Default tracks when it is, and copies nothing for an unknown ID", async () => {
      const study = await made("Study", ["Liver"]);
      const { app } = accountApp();

      expect(
        await run(copyCollectionTracks, app, { trackIds: [study.tracks[0].id] }),
      ).toMatchObject({
        ok: true,
        value: {
          collection: { name: "My custom tracks", builtIn: "customTracks", trackCount: 1 },
        },
      });
      const defaultTracks = await builtInOf("defaultTracks");
      expect(
        await run(copyCollectionTracks, app, {
          trackIds: [study.tracks[0].id],
          collectionId: defaultTracks.id,
        }),
      ).toMatchObject({
        ok: true,
        value: { collection: { name: "Default tracks", builtIn: "defaultTracks", trackCount: 3 } },
      });
      const unknown = crypto.randomUUID();
      expect(
        await run(copyCollectionTracks, app, { trackIds: [study.tracks[0].id, unknown] }),
      ).toMatchObject({ ok: false, code: "TRACK_NOT_FOUND" });
      expect(await listed()).toEqual([{ name: "Study", titles: ["Liver"] }]);
      expect((await builtInOf("customTracks")).tracks.map(({ entry }) => entry)).toEqual([
        study.tracks[0].entry,
      ]);
    });

    it("reports what the server refuses, such as a collection with no room, as the command's failure", async () => {
      // 400 tracks, which leaves room for 100.
      const full = await made(
        "Full",
        Array.from({ length: 200 }, (_, index) => `Track ${index}`),
      );
      const trackIds = full.tracks.map(({ id }) => id);
      await collectionsOf("user_alice").copyTracks(full.id, { to: full.id, trackIds });
      const { app, changed } = accountApp();

      expect(
        await run(copyCollectionTracks, app, {
          trackIds: trackIds.slice(0, 101),
          collectionId: full.id,
        }),
      ).toEqual({
        ok: false,
        code: "LIMIT",
        error: "Full holds at most 500. 400 leaves room for 100, not 101.",
      });
      expect(changed).not.toHaveBeenCalled();
    });
  });

  describe("move_collection_tracks", () => {
    it("moves tracks of one collection to another, keeping their IDs and their order", async () => {
      const study = await made("Study", ["Liver", "Kidney", "Heart"]);
      const keep = await made("Keep", ["Lung"]);
      const { app, changed, list } = accountApp();
      const [liver, kidney, heart] = study.tracks;

      const result = await run(moveCollectionTracks, app, {
        trackIds: [heart.id, liver.id],
        collectionId: keep.id,
      });

      expect(result).toEqual({
        ok: true,
        value: {
          from: { id: study.id, name: "Study", trackCount: 1 },
          to: { id: keep.id, name: "Keep", trackCount: 3 },
          moved: [
            { id: liver.id, title: "Liver", type: "bigwig" },
            { id: heart.id, title: "Heart", type: "bigwig" },
          ],
        },
      });
      const after = (await collectionsOf("user_alice").list("hg38")).collections;
      expect(after.find(({ id }) => id === keep.id)!.tracks.map(({ id }) => id)).toEqual([
        keep.tracks[0].id,
        liver.id,
        heart.id,
      ]);
      expect(after.find(({ id }) => id === study.id)!.tracks.map(({ id }) => id)).toEqual([
        kidney.id,
      ]);
      expect(changed).toHaveBeenCalledOnce();
      // Finding the collection and the tracks shares one list of the user's collections.
      expect(list).toHaveBeenCalledOnce();
    });

    it("moves nothing for tracks of two collections, Library tracks, another assembly's, or to the same collection", async () => {
      const study = await made("Study", ["Liver"]);
      const keep = await made("Keep", ["Lung"]);
      const mouse = await made("Mouse", ["Cortex"], "user_alice", "mm10");
      const { app, changed } = accountApp();
      const move = (trackIds: string[], collectionId = keep.id) =>
        run(moveCollectionTracks, app, { trackIds, collectionId });

      expect(await move([study.tracks[0].id, keep.tracks[0].id], study.id)).toEqual({
        ok: false,
        code: "INVALID_PARAMS",
        error: "The tracks are in Study and Keep. Move the tracks of one collection at a time.",
      });
      for (const trackId of ["gencode-genes::gencode-50-basic", mouse.tracks[0].id])
        expect(await move([trackId])).toEqual({
          ok: false,
          code: "TRACK_NOT_FOUND",
          error: `No hg38 collection of the user's has a track with the ID ${trackId}. Use IDs from find_collection_tracks; Library tracks can't be moved, only copied.`,
        });
      expect(await move([study.tracks[0].id], study.id)).toEqual({
        ok: false,
        code: "INVALID_INPUT",
        error: "Tracks cannot move to the same collection",
      });

      expect(await listed()).toEqual([
        { name: "Study", titles: ["Liver"] },
        { name: "Keep", titles: ["Lung"] },
      ]);
      expect(changed).not.toHaveBeenCalled();
    });
  });

  describe("cancelling", () => {
    it("starts no change once the call is cancelled, and fails with CANCELLED", async () => {
      const controller = new AbortController();
      const { app, changed } = accountApp({ signal: controller.signal });
      controller.abort();

      expect(await run(saveSessionTracks, app, { newCollectionName: "Late" })).toEqual({
        ok: false,
        code: "CANCELLED",
        error: "The command was cancelled",
      });
      expect(await listed()).toEqual([]);
      expect(changed).not.toHaveBeenCalled();
    });

    it("reports a change it made when the call is cancelled after, rather than CANCELLED", async () => {
      const controller = new AbortController();
      const { app, changed } = accountApp({ signal: controller.signal });
      // The agent cancels once the change is saved, while the tabs are being told.
      changed.mockImplementation(async () => controller.abort());

      expect(
        await runAccountCommand(createCollection, app, { name: "Saved" }, controller.signal),
      ).toMatchObject({ ok: true, value: { collection: { name: "Saved" } } });
      expect(await listed()).toEqual([{ name: "Saved", titles: [] }]);
    });
  });

  describe("create_collection and rename_collection", () => {
    it("creates an empty collection for the session's assembly, and renames the user's collections only", async () => {
      const { app, changed } = accountApp({ session: starting("mm10") });

      const created = await run(createCollection, app, { name: "  Mouse work " });
      expect(created).toEqual({
        ok: true,
        value: { collection: { id: expect.any(String), name: "Mouse work", trackCount: 0 } },
      });
      if (!created.ok) throw new Error(created.error);
      const { id } = (created.value as { collection: { id: string } }).collection;

      expect(await run(renameCollection, app, { collectionId: id, name: "Cortex" })).toEqual({
        ok: true,
        value: { collection: { id, name: "Cortex", trackCount: 0 } },
      });
      expect(
        await run(renameCollection, app, { collectionId: "gencode-genes", name: "Mine" }),
      ).toMatchObject({
        ok: false,
        code: "NOT_FOUND",
      });
      expect(await listed("user_alice", "mm10")).toEqual([{ name: "Cortex", titles: [] }]);
      expect(await listed()).toEqual([]);
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it("renames neither built-in collection", async () => {
      const { app, changed } = accountApp();
      for (const which of builtInSchema.options) {
        const { id, name } = await builtInOf(which);
        expect(await run(renameCollection, app, { collectionId: id, name: "Mine" })).toMatchObject({
          ok: false,
          error: expect.stringContaining(`${name} can't be renamed.`),
        });
        expect(await builtInOf(which)).toMatchObject({ id, name });
      }
      expect(changed).not.toHaveBeenCalled();
    });
  });
  describe("removals and Recently deleted", () => {
    const ids = <T extends { id: string }>(items: readonly T[]) => items.map(({ id }) => id);

    it("removes tracks of several collections to Recently deleted, all or none, and tells the tabs", async () => {
      const liver = await made("Liver work", ["Liver A", "Liver B", "Liver C"]);
      const brain = await made("Brain work", ["Brain A"]);
      const theirs = await made("Bob's", ["Bob A"], "user_bob");
      const { app, changed } = accountApp();
      const [, liverB, liverC] = liver.tracks;

      for (const trackIds of [
        [liverB.id, "gencode-genes::gencode-v40"],
        [liverB.id, theirs.tracks[0].id],
      ])
        expect(await run(removeCollectionTracks, app, { trackIds })).toMatchObject({
          ok: false,
          code: "TRACK_NOT_FOUND",
        });
      expect(changed).not.toHaveBeenCalled();

      const result = await run(removeCollectionTracks, app, {
        trackIds: [liverB.id, brain.tracks[0].id, liverC.id],
      });
      expect(result).toEqual({
        ok: true,
        value: {
          collections: [
            {
              collection: { id: liver.id, name: "Liver work", trackCount: 1 },
              removed: [
                { id: liverB.id, title: "Liver B", type: "bigwig" },
                { id: liverC.id, title: "Liver C", type: "bigwig" },
              ],
            },
            {
              collection: { id: brain.id, name: "Brain work", trackCount: 0 },
              removed: [{ id: brain.tracks[0].id, title: "Brain A", type: "bigwig" }],
            },
          ],
        },
      });
      expect(await listed()).toEqual([
        { name: "Liver work", titles: ["Liver A"] },
        { name: "Brain work", titles: [] },
      ]);
      expect(ids((await collectionsOf("user_alice").trash("hg38")).tracks).toSorted()).toEqual(
        [liverB.id, liverC.id, brain.tracks[0].id].toSorted(),
      );
      expect(await listed("user_bob")).toEqual([{ name: "Bob's", titles: ["Bob A"] }]);
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it("deletes the user's collections of the session's assembly to Recently deleted, all or none, never a built-in one", async () => {
      const liver = await made("Liver work", ["Liver A"]);
      const brain = await made("Brain work", []);
      const mouse = await made("Mouse work", [], "user_alice", "mm10");
      const customTracks = await builtInOf("customTracks");
      const defaultTracks = await builtInOf("defaultTracks");
      const { app, changed } = accountApp();

      // The built-in collections can't be deleted, so a request naming one deletes nothing.
      for (const [collectionIds, code] of [
        [[liver.id, "gencode-genes"], "NOT_FOUND"],
        [[liver.id, mouse.id], "NOT_FOUND"],
        [[liver.id, customTracks.id], "INVALID_INPUT"],
        [[liver.id, defaultTracks.id], "INVALID_INPUT"],
      ] as const)
        expect(
          await run(deleteCollections, app, { collectionIds: [...collectionIds] }),
        ).toMatchObject({ ok: false, code });
      expect(await listed()).toHaveLength(2);

      expect(await run(deleteCollections, app, { collectionIds: [liver.id, brain.id] })).toEqual({
        ok: true,
        value: {
          deleted: [
            { id: liver.id, name: "Liver work", trackCount: 1 },
            { id: brain.id, name: "Brain work", trackCount: 0 },
          ],
        },
      });
      expect(await listed()).toEqual([]);
      expect(await listed("user_alice", "mm10")).toHaveLength(1);
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it("lists Recently deleted for the session's assembly and restores items to their place", async () => {
      const liver = await made("Liver work", ["Liver A", "Liver B", "Liver C"]);
      const brain = await made("Brain work", ["Brain A"]);
      const mouse = await made("Mouse work", [], "user_alice", "mm10");
      await collectionsOf("user_alice").removeTracks(liver.id, { trackIds: [liver.tracks[1].id] });
      await collectionsOf("user_alice").remove(brain.id);
      await collectionsOf("user_alice").remove(mouse.id);
      const { app, changed } = accountApp();

      expect(await run(listRecentlyDeleted, app, {})).toEqual({
        ok: true,
        value: {
          assembly: "hg38",
          collections: [
            {
              id: brain.id,
              name: "Brain work",
              trackCount: 1,
              deletedAt: expect.any(String),
              daysLeft: 30,
            },
          ],
          tracks: [
            {
              id: liver.tracks[1].id,
              title: "Liver B",
              type: "bigwig",
              collectionId: liver.id,
              collectionName: "Liver work",
              deletedAt: expect.any(String),
              daysLeft: 30,
            },
          ],
        },
      });

      // Only what this assembly's Recently deleted holds.
      for (const params of [
        { collectionIds: [mouse.id] },
        { trackIds: [liver.tracks[0].id] },
        { collectionIds: [] },
      ])
        expect(await run(restoreRecentlyDeleted, app, params)).toMatchObject({ ok: false });
      expect(changed).not.toHaveBeenCalled();

      expect(
        await run(restoreRecentlyDeleted, app, {
          collectionIds: [brain.id],
          trackIds: [liver.tracks[1].id],
        }),
      ).toMatchObject({ ok: true });
      expect(await listed()).toEqual([
        { name: "Liver work", titles: ["Liver A", "Liver B", "Liver C"] },
        { name: "Brain work", titles: ["Brain A"] },
      ]);
      expect(await run(listRecentlyDeleted, app, {})).toMatchObject({
        value: { collections: [], tracks: [] },
      });
      expect(changed).toHaveBeenCalledOnce();
    });
  });
});
