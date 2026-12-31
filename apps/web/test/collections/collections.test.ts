import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createCollections,
  purgeCollectionsTrash,
  type Collections,
} from "../../features/collections/server/collections";
import { collectionTracksTable, collectionsTable } from "../../features/collections/server/table";
import { maxTrackMetadataBytes } from "../../features/browser/trackMetadata";
import {
  entryBytes,
  maxAccountTrackBytes,
  maxCollections,
  maxCollectionTrackBytes,
  maxCollectionTracks,
  maxDefaultTracks,
  maxTracksPerRequest,
  type BuiltIn,
  type TrackChange,
  type TrackEdit,
  type TrackEntry,
} from "../../features/collections/schema";
import { readLibraryCollection } from "../../features/collections/library";
import { trackChange } from "../../features/collections/trackChanges";
import { createTestDatabase, testServerUrl } from "../sessionFixtures";

// Real PostgreSQL with the committed migrations; see sessionFixtures.ts.
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: NodePgDatabase;

function as(userId: string | null) {
  return createCollections({ db, identity: { userId: async () => userId } });
}
const alice = () => as("user_alice");
const bob = () => as("user_bob");

const entry = (title: string, color = "#2266aa"): TrackEntry => ({
  type: "bigwig",
  base: { title, display: "full", height: 50, color },
  config: { url: `https://example.org/${encodeURIComponent(title)}.bw` },
  metadata: { Assay: "DNase-seq" },
});
const track = (title: string) => ({ entry: entry(title) });
const edit = (trackId: string, change: TrackChange): TrackEdit => ({ trackId, change });
/** The user's collections but the built-in ones, which every listing includes. */
const own = async (user: Collections) =>
  (await user.list("hg38")).collections.filter(({ builtIn }) => builtIn === null);
const builtIn = async (user: Collections, which: BuiltIn) =>
  (await user.list("hg38")).collections.find((each) => each.builtIn === which)!;
const startingTitles = ["GENCODE 50 basic", "Human cCREs"];
const titles = (tracks: { entry: TrackEntry }[]) => tracks.map(({ entry }) => entry.base.title);

describe.skipIf(!testServerUrl)("collections", () => {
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

  it("creates collections for the acting user and lists them by assembly, tracks in order", async () => {
    const study = await alice().create({
      assembly: "hg38",
      name: "  Liver study ",
      tracks: [track("Liver"), track("Kidney")],
    });
    const mouse = await alice().create({ assembly: "mm10", name: "Mouse" });
    expect(await alice().assemblyOf(mouse.id)).toEqual({ assembly: "mm10" });
    await expect(bob().assemblyOf(mouse.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await bob().create({ assembly: "hg38", name: "Bob's" });

    expect(study).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      assembly: "hg38",
      name: "Liver study",
      builtIn: null,
      tracks: [
        { id: expect.stringMatching(/^[0-9a-f-]{36}$/), entry: entry("Liver") },
        { id: expect.stringMatching(/^[0-9a-f-]{36}$/), entry: entry("Kidney") },
      ],
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(await own(alice())).toEqual([study]);
  });

  it("holds tracks by value: the same file twice is two tracks, and an edit changes one", async () => {
    const first = await alice().create({
      assembly: "hg38",
      name: "First",
      tracks: [track("Liver")],
    });
    const second = await alice().create({ assembly: "hg38", name: "Second" });
    const { added } = await alice().addTracks(first.id, { tracks: [track("Liver")] });
    await alice().copyTracks(first.id, { to: second.id, trackIds: [first.tracks[0].id] });

    const edited = await alice().editTracks(first.id, {
      edits: [edit(first.tracks[0].id, { base: { color: "#cc0000" } })],
    });

    expect(edited.tracks).toEqual([
      { id: first.tracks[0].id, entry: entry("Liver", "#cc0000") },
      { id: added[0], entry: entry("Liver") },
    ]);
    const [, copy] = await own(alice());
    expect(copy.tracks).toEqual([{ id: expect.any(String), entry: entry("Liver") }]);
    expect(copy.tracks[0].id).not.toBe(first.tracks[0].id);
  });

  it("changes only the fields an edit names, on every track it names, at once or not at all", async () => {
    const study = await alice().create({
      assembly: "hg38",
      name: "Study",
      tracks: [track("Liver"), track("Kidney"), track("Heart")],
    });
    const [liver, kidney, heart] = study.tracks;

    // A field renamed on two tracks, one also changing type, as another tab colors the first.
    await alice().editTracks(study.id, {
      edits: [edit(liver.id, { base: { color: "#cc0000" } })],
    });
    const { tracks } = await alice().editTracks(study.id, {
      edits: [
        edit(kidney.id, {
          type: "dynseq",
          base: { title: "Kidney scores" },
          config: { set: { twoBitUrl: "https://example.org/hg38.2bit" } },
          metadata: { set: { Method: "DNase-seq" }, remove: ["Assay"] },
        }),
        edit(liver.id, { metadata: { set: { Method: "DNase-seq" }, remove: ["Assay"] } }),
      ],
    });

    const metadata = { Method: "DNase-seq" };
    expect(tracks).toEqual([
      { id: liver.id, entry: { ...entry("Liver", "#cc0000"), metadata } },
      {
        id: kidney.id,
        entry: {
          type: "dynseq",
          base: { ...entry("Kidney").base, title: "Kidney scores" },
          config: { ...entry("Kidney").config, twoBitUrl: "https://example.org/hg38.2bit" },
          metadata,
        },
      },
      heart,
    ]);

    // One refused edit keeps the rest from being saved.
    await expect(
      alice().editTracks(study.id, {
        edits: [
          edit(heart.id, { base: { height: 99 } }),
          edit(liver.id, { metadata: { set: { Notes: "x".repeat(maxTrackMetadataBytes) } } }),
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await own(alice()))[0].tracks).toEqual(tracks);
  });

  it("keeps what one tab set in a group of settings when another saves, then undoes, the setting beside it", async () => {
    const coverage = { show: true, height: 60, graph: "bars" };
    const reads = (changed: Partial<typeof coverage> = {}): TrackEntry => ({
      ...entry("Reads"),
      type: "bam",
      config: { url: "https://example.org/reads.bam", coverage: { ...coverage, ...changed } },
    });
    const study = await alice().create({
      assembly: "hg38",
      name: "Study",
      tracks: [{ entry: reads() }],
    });
    // Each change is made from the track as its tab shows it, without the other tab's.
    const save = async (before: TrackEntry, after: TrackEntry) => {
      const edits = [edit(study.tracks[0].id, trackChange(before, after)!)];
      return (await alice().editTracks(study.id, { edits })).tracks[0].entry;
    };

    await save(reads(), reads({ graph: "line" }));
    expect(await save(reads(), reads({ height: 80 }))).toEqual(
      reads({ graph: "line", height: 80 }),
    );
    expect(await save(reads({ height: 80 }), reads())).toEqual(reads({ graph: "line" }));
  });

  it("keeps an edit to a track stored as the old layered signal type", async () => {
    const { id, tracks } = await alice().create({
      assembly: "hg38",
      name: "Study",
      tracks: [track("Conservation")],
    });
    const { base, metadata } = entry("Conservation");
    const primary = { id: "phyloP", label: "phyloP", color: "#2266aa" };
    const sources = [{ ...primary, url: "https://example.org/old.bw" }];
    // The API stores the current type, so only an older version of the app could have left this.
    await db
      .update(collectionTracksTable)
      .set({
        entry: { type: "bigwig-signal", base, metadata, config: { assembly: "hg38", sources } },
      })
      .where(eq(collectionTracksTable.id, tracks[0].id));

    const edited = await alice().editTracks(id, {
      edits: [edit(tracks[0].id, { config: { set: { url: "https://example.org/new.bw" } } })],
    });
    expect(edited.tracks[0].entry).toEqual({
      ...entry("Conservation"),
      config: {
        url: "https://example.org/new.bw",
        signal: { assembly: "hg38", primary, overlays: [] },
      },
    });
  });

  it("edits every track of a full collection in one request", async () => {
    const titled = (from: number, length: number) =>
      Array.from({ length }, (_, index) => track(`Track ${from + index}`));
    const { id } = await alice().create({ assembly: "hg38", name: "Full", tracks: titled(0, 200) });
    await alice().addTracks(id, { tracks: titled(200, 200) });
    const { collection } = await alice().addTracks(id, { tracks: titled(400, 100) });
    expect(collection.tracks).toHaveLength(maxCollectionTracks);

    const { tracks } = await alice().editTracks(id, {
      edits: collection.tracks.map((each) => edit(each.id, { base: { height: 20 } })),
    });
    expect(tracks.map((each) => each.entry.base)).toEqual(
      collection.tracks.map((each) => ({ ...each.entry.base, height: 20 })),
    );
    // The size of each track, which the account's limit counts, follows the edit.
    const [{ held }] = await db
      .select({ held: sql<number>`sum(bytes)`.mapWith(Number) })
      .from(collectionTracksTable);
    expect(held).toBe(tracks.reduce((sum, each) => sum + entryBytes(each.entry), 0));
  });

  it("saves a copy of a Library track like any other track, keeping no link to the Library", async () => {
    const [library] = (await readLibraryCollection("encode-aggregate-signals")).tracks;
    // As the Collections page sends a Library row copied to a new collection or one of the user's.
    const copy = { entry: library.entry };

    const created = await alice().create({ assembly: "hg38", name: "Copies", tracks: [copy] });
    const customTracks = await builtIn(alice(), "customTracks");
    const { collection: saved } = await alice().addTracks(customTracks.id, { tracks: [copy] });

    for (const { tracks } of [created, saved])
      expect(tracks).toEqual([{ id: expect.any(String), entry: library.entry }]);
  });

  describe("built-in collections", () => {
    it("makes one of each on the first listing, however many come at once, and never again", async () => {
      await alice().create({ assembly: "hg38", name: "Study" });
      // Open the pool's connections first, or the first listing is done before the others connect.
      await Promise.all(Array.from({ length: 8 }, () => db.execute(sql`select pg_sleep(0.1)`)));
      const listings = await Promise.all(
        Array.from({ length: 4 }, async () => (await alice().list("hg38")).collections),
      );
      for (const collections of listings) {
        expect(collections).toEqual(listings[0]);
        expect(
          collections.map(({ name, builtIn, tracks }) => [name, builtIn, titles(tracks)]),
        ).toEqual(
          expect.arrayContaining([
            ["Study", null, []],
            ["My custom tracks", "customTracks", []],
            ["Default tracks", "defaultTracks", startingTitles],
          ]),
        );
        expect(collections).toHaveLength(3);
      }

      // Emptied, it stays empty.
      const { id, tracks } = await builtIn(alice(), "defaultTracks");
      await alice().removeTracks(id, { trackIds: tracks.map((each) => each.id) });
      expect(await builtIn(alice(), "defaultTracks")).toMatchObject({ id, tracks: [] });
      // Bob's are his own.
      expect(titles((await builtIn(bob(), "defaultTracks")).tracks)).toEqual(startingTitles);
    });

    it("makes none for an assembly the app doesn't support, as a request can name any", async () => {
      expect(await alice().list("made-up")).toEqual({ collections: [] });
      expect(await alice().list("constructor")).toEqual({ collections: [] });
      expect(await db.select().from(collectionsTable)).toEqual([]);
    });

    it("keeps updated_at at created_at until someone changes Default tracks, so a migration can tell", async () => {
      const unchanged = async () =>
        db
          .select({ owner: collectionsTable.owner })
          .from(collectionsTable)
          .where(
            sql`${collectionsTable.startsSessions} and ${collectionsTable.updatedAt} = ${collectionsTable.createdAt}`,
          );
      const { id, tracks } = await builtIn(alice(), "defaultTracks");
      await bob().list("hg38");
      expect(await unchanged()).toHaveLength(2);

      await alice().editTracks(id, { edits: [edit(tracks[0].id, { base: { height: 20 } })] });
      expect(await unchanged()).toEqual([{ owner: "user_bob" }]);
    });

    it("refuses to rename or delete either", async () => {
      for (const which of ["customTracks", "defaultTracks"] as const) {
        const { id, name } = await builtIn(alice(), which);
        await expect(alice().rename(id, { name: "Inbox" })).rejects.toMatchObject({
          code: "INVALID_INPUT",
          message: `${name} can't be renamed.`,
        });
        await expect(alice().remove(id)).rejects.toMatchObject({
          code: "INVALID_INPUT",
          message: `${name} can't be deleted.`,
        });
        expect(await builtIn(alice(), which)).toMatchObject({ id, name });
      }
      expect((await alice().trash("hg38")).collections).toEqual([]);
    });

    it("brings back one that an older app version sharing the database deleted", async () => {
      const { id } = await builtIn(alice(), "defaultTracks");
      await db
        .update(collectionsTable)
        .set({ deletedAt: new Date() })
        .where(eq(collectionsTable.id, id));

      expect(await builtIn(alice(), "defaultTracks")).toMatchObject({ id });
      expect(titles((await builtIn(alice(), "defaultTracks")).tracks)).toEqual(startingTitles);
    });

    it("keeps their names whatever an older app version sharing the database stored", async () => {
      // As that version makes the default collection, which its user can also rename.
      await db.insert(collectionsTable).values({
        owner: "user_alice",
        assembly: "hg38",
        name: "Default collection",
        isDefault: true,
      });
      const { id, name } = await builtIn(alice(), "customTracks");
      expect(name).toBe("My custom tracks");

      const { collection, added } = await alice().addTracks(id, { tracks: [track("Liver")] });
      expect(collection.name).toBe("My custom tracks");
      await alice().removeTracks(id, { trackIds: added });
      expect((await alice().trash("hg38")).tracks).toMatchObject([
        { collectionName: "My custom tracks" },
      ]);
    });

    it("holds in Default tracks only what a new session has room for, however tracks arrive", async () => {
      const { id, tracks } = await builtIn(alice(), "defaultTracks");
      const batch = (length: number) =>
        Array.from({ length }, (_, index) => track(`Track ${index}`));
      const { collection: full } = await alice().addTracks(id, {
        tracks: batch(maxDefaultTracks - tracks.length),
      });
      expect(full.tracks).toHaveLength(maxDefaultTracks);
      const study = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: [track("Liver")],
      });
      const trackIds = [study.tracks[0].id];

      const refused = {
        code: "LIMIT",
        message:
          "Default tracks holds at most 49. 49 leaves room for 0, not 1. A new session holds 50 tracks, counting the ruler.",
      };
      await expect(alice().addTracks(id, { tracks: [track("Liver")] })).rejects.toMatchObject(
        refused,
      );
      await expect(alice().copyTracks(study.id, { to: id, trackIds })).rejects.toMatchObject(
        refused,
      );
      await expect(alice().moveTracks(study.id, { to: id, trackIds })).rejects.toMatchObject(
        refused,
      );
      await alice().removeTracks(id, { trackIds: [full.tracks[0].id] });
      await alice().addTracks(id, { tracks: [track("Instead")] });
      await expect(alice().restore({ trackIds: [full.tracks[0].id] })).rejects.toMatchObject(
        refused,
      );
      await expect(
        alice().replaceTracks(id, { tracks: batch(maxDefaultTracks + 1) }),
      ).rejects.toMatchObject({ code: "LIMIT" });
      // Refused whole: the tracks it would have replaced are still there.
      expect((await builtIn(alice(), "defaultTracks")).tracks).toHaveLength(maxDefaultTracks);
    });
  });

  it("replaces a collection's tracks, counting only the new ones, and undoes it, restoring them in their order", async () => {
    const { id, tracks } = await builtIn(alice(), "defaultTracks");
    const fill = Array.from({ length: maxDefaultTracks }, (_, index) => track(`Track ${index}`));

    const { collection, added, replaced } = await alice().replaceTracks(id, { tracks: fill });
    expect(collection.tracks.map((each) => each.id)).toEqual(added);
    expect(titles(collection.tracks)).toEqual(titles(fill));
    expect(replaced.toSorted()).toEqual(tracks.map((each) => each.id).toSorted());
    expect((await alice().trash("hg38")).tracks.map((each) => each.id)).toEqual(
      tracks.map((each) => each.id),
    );

    // The new ones go for good.
    expect((await alice().undoReplace(id, { added, replaced })).tracks).toEqual(tracks);
    expect((await builtIn(alice(), "defaultTracks")).tracks).toEqual(tracks);
    expect(await alice().trash("hg38")).toEqual({ collections: [], tracks: [] });
  });

  it("undoes none of a replacement when tracks added since leave the old ones no room", async () => {
    const { id, tracks } = await builtIn(alice(), "defaultTracks");
    const { added, replaced } = await alice().replaceTracks(id, { tracks: [track("Liver")] });
    // As an agent can. With the new track gone, there's room for one of the two old ones.
    const since = Array.from({ length: maxDefaultTracks - 1 }, (_, index) =>
      track(`Track ${index}`),
    );
    const { collection: full } = await alice().addTracks(id, { tracks: since });

    await expect(alice().undoReplace(id, { added, replaced })).rejects.toMatchObject({
      code: "LIMIT",
    });
    expect((await builtIn(alice(), "defaultTracks")).tracks).toEqual(full.tracks);
    expect((await alice().trash("hg38")).tracks.map((each) => each.id).toSorted()).toEqual(
      tracks.map((each) => each.id).toSorted(),
    );
  });

  describe("order", () => {
    async function study(...names: string[]) {
      const made = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: names.map(track),
      });
      const ids = new Map(made.tracks.map(({ id, entry }) => [entry.base.title, id]));
      return { ...made, idOf: (name: string) => ids.get(name)! };
    }
    const shown = async () => titles((await own(alice()))[0].tracks);

    it("puts tracks together at either end or before another, in the order named", async () => {
      const { id, idOf } = await study("A", "B", "C", "D", "E");
      const move = async (names: string[], to: "start" | "end" | { before: string }) =>
        titles((await alice().reorderTracks(id, { trackIds: names.map(idOf), to })).tracks);

      expect(await move(["D"], "start")).toEqual(["D", "A", "B", "C", "E"]);
      expect(await move(["D"], "end")).toEqual(["A", "B", "C", "E", "D"]);
      // From places apart, before one that is itself moving: the next that isn't.
      expect(await move(["D", "A", "C"], { before: idOf("C") })).toEqual(["B", "D", "A", "C", "E"]);
      expect(await shown()).toEqual(["B", "D", "A", "C", "E"]);

      // Added later, a track goes to the end.
      await alice().addTracks(id, { tracks: [track("F")] });
      expect(await shown()).toEqual(["B", "D", "A", "C", "E", "F"]);
    });

    it("puts every track of a full collection in order at once, with one added meanwhile after them", async () => {
      const names = Array.from({ length: maxCollectionTracks - 1 }, (_, i) => `Track ${i}`);
      const { id } = await study(...names.slice(0, maxTracksPerRequest));
      for (let at = maxTracksPerRequest; at < names.length; at += maxTracksPerRequest)
        await alice().addTracks(id, {
          tracks: names.slice(at, at + maxTracksPerRequest).map(track),
        });
      const [{ tracks }] = await own(alice());
      await alice().addTracks(id, { tracks: [track("New")] });

      const trackIds = tracks.map((each) => each.id).toReversed();
      const saved = await alice().reorderTracks(id, { trackIds, to: "start" });
      expect(titles(saved.tracks)).toEqual([...names.toReversed(), "New"]);
    });

    it("ignores tracks that are gone, but not a place that is, and restores a removed track beside its neighbors", async () => {
      const { id, idOf } = await study("A", "B", "C", "D");
      await alice().removeTracks(id, { trackIds: [idOf("B")] });
      const { tracks } = await alice().reorderTracks(id, {
        trackIds: [idOf("B"), idOf("D")],
        to: { before: idOf("C") },
      });
      expect(titles(tracks)).toEqual(["A", "D", "C"]);
      await expect(
        alice().reorderTracks(id, { trackIds: [idOf("A")], to: { before: idOf("B") } }),
      ).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
      await alice().restore({ trackIds: [idOf("B")] });
      expect(await shown()).toEqual(["A", "B", "D", "C"]);
    });

    it("marks Default tracks changed only when its order changes, and leaves other collections alone", async () => {
      const { id: other } = await study("A", "B");
      const { id, tracks, createdAt } = await builtIn(alice(), "defaultTracks");
      const [genes, ccres] = tracks.map((each) => each.id);
      const same = await alice().reorderTracks(id, { trackIds: [genes], to: "start" });
      expect(same.updatedAt).toEqual(createdAt);
      const changed = await alice().reorderTracks(id, { trackIds: [ccres], to: "start" });
      expect(changed.updatedAt.getTime()).toBeGreaterThan(createdAt.getTime());
      expect(titles(changed.tracks)).toEqual(startingTitles.toReversed());

      // Tracks of another collection aren't in this one.
      await alice().reorderTracks(other, { trackIds: [genes, ccres], to: "start" });
      expect(titles((await builtIn(alice(), "defaultTracks")).tracks)).toEqual(
        startingTitles.toReversed(),
      );
      await expect(
        bob().reorderTracks(other, { trackIds: [genes], to: "start" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  it("copies and moves tracks to the end of another collection; a move keeps their IDs", async () => {
    const from = await alice().create({
      assembly: "hg38",
      name: "From",
      tracks: [track("Liver"), track("Kidney"), track("Heart")],
    });
    const to = await alice().create({ assembly: "hg38", name: "To", tracks: [track("Lung")] });
    const [liver, kidney, heart] = from.tracks.map(({ id }) => id);

    // A copy into the same collection is a second track to display differently.
    const copied = await alice().copyTracks(from.id, { to: from.id, trackIds: [liver] });
    expect(titles(copied.collection.tracks)).toEqual(["Liver", "Kidney", "Heart", "Liver"]);

    const moved = await alice().moveTracks(from.id, { to: to.id, trackIds: [heart, kidney] });
    expect(moved.moved).toEqual([kidney, heart]);
    expect(titles(moved.from.tracks)).toEqual(["Liver", "Liver"]);
    expect(moved.to.tracks.map(({ id, entry }) => [id, entry.base.title])).toEqual([
      [to.tracks[0].id, "Lung"],
      [kidney, "Kidney"],
      [heart, "Heart"],
    ]);

    await expect(
      alice().moveTracks(from.id, { to: to.id, trackIds: [kidney] }),
    ).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
    await expect(
      alice().moveTracks(from.id, { to: from.id, trackIds: [liver] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const mouse = await alice().create({ assembly: "mm10", name: "Mouse" });
    await expect(
      alice().copyTracks(from.id, { to: mouse.id, trackIds: [liver] }),
    ).rejects.toMatchObject({ code: "ASSEMBLY_MISMATCH" });
  });

  it("removes only tracks a collection has, and deletes a collection with its tracks to Recently deleted", async () => {
    const study = await alice().create({
      assembly: "hg38",
      name: "Study",
      tracks: [track("Liver"), track("Kidney")],
    });
    const other = await alice().create({
      assembly: "hg38",
      name: "Other",
      tracks: [track("Lung")],
    });

    const removed = await alice().removeTracks(study.id, {
      trackIds: [study.tracks[0].id, other.tracks[0].id],
    });
    expect(removed.removed).toEqual([study.tracks[0].id]);
    expect(titles(removed.collection.tracks)).toEqual(["Kidney"]);

    await alice().remove(study.id);
    expect((await own(alice())).map(({ name }) => name)).toEqual(["Other"]);
    // The collection waits with the track it still held; Liver, removed before, goes with it.
    expect(await alice().trash("hg38")).toEqual({
      collections: [
        {
          id: study.id,
          name: "Study",
          trackCount: 1,
          deletedAt: expect.any(Date),
        },
      ],
      tracks: [],
    });
  });

  it("hides another user's collections from every operation", async () => {
    const mine = await alice().create({ assembly: "hg38", name: "Mine", tracks: [track("Liver")] });
    const other = await bob().create({ assembly: "hg38", name: "Bob's" });
    const [liver] = mine.tracks.map(({ id }) => id);

    for (const attempt of [
      () => bob().rename(mine.id, { name: "Taken" }),
      () => bob().remove(mine.id),
      () => bob().addTracks(mine.id, { tracks: [track("Kidney")] }),
      () => bob().replaceTracks(mine.id, { tracks: [track("Kidney")] }),
      () => bob().undoReplace(mine.id, { added: [liver], replaced: [] }),
      () => bob().editTracks(mine.id, { edits: [edit(liver, { base: { title: "Taken" } })] }),
      () => bob().removeTracks(mine.id, { trackIds: [liver] }),
      () => bob().copyTracks(mine.id, { to: other.id, trackIds: [liver] }),
      () => bob().moveTracks(other.id, { to: mine.id, trackIds: [liver] }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await own(alice())).toEqual([mine]);
  });

  it("refuses collections and tracks past the limits", async () => {
    const batch = Array.from({ length: maxTracksPerRequest }, (_, index) => track(`T${index}`));
    const full = await alice().create({ assembly: "hg38", name: "Full", tracks: batch });
    while ((await own(alice()))[0].tracks.length < maxCollectionTracks) {
      const room = maxCollectionTracks - (await own(alice()))[0].tracks.length;
      await alice().addTracks(full.id, { tracks: batch.slice(0, room) });
    }
    await expect(alice().addTracks(full.id, { tracks: [track("One more")] })).rejects.toMatchObject(
      { code: "LIMIT" },
    );

    for (let index = 1; index < maxCollections; index++) {
      await alice().create({ assembly: "hg38", name: `Collection ${index}` });
    }
    await expect(alice().create({ assembly: "hg38", name: "One more" })).rejects.toMatchObject({
      code: "LIMIT",
    });
    // The built-in collections aren't among those an account may keep, so it still gets them.
    expect((await alice().list("hg38")).collections).toHaveLength(maxCollections + 2);
  });

  it("refuses tracks bigger than a session takes, however they arrive", async () => {
    const study = await alice().create({
      assembly: "hg38",
      name: "Study",
      tracks: [track("Liver")],
    });
    const notes = { ...entry("Notes"), metadata: { Notes: "x".repeat(maxTrackMetadataBytes) } };
    const longUrl = {
      ...entry("Long URL"),
      config: { url: `https://example.org/${"a".repeat(maxCollectionTrackBytes)}.bw` },
    };

    await expect(
      alice().create({ assembly: "hg38", name: "Big", tracks: [{ entry: notes }] }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("metadata"),
    });
    await expect(
      alice().addTracks(study.id, { tracks: [{ entry: longUrl }] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      alice().replaceTracks(study.id, { tracks: [{ entry: notes }] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      alice().editTracks(study.id, {
        edits: [edit(study.tracks[0].id, { config: { set: longUrl.config } })],
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      alice().editTracks(study.id, {
        edits: [edit(study.tracks[0].id, { metadata: { set: notes.metadata } })],
      }),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: expect.stringContaining("metadata"),
    });

    const collections = await own(alice());
    expect(collections.map(({ name, tracks }) => [name, titles(tracks)])).toEqual([
      ["Study", ["Liver"]],
    ]);
  });

  it("keeps each account's tracks within its byte limit, however they arrive", async () => {
    // A track of exactly `bytes` bytes as JSON.
    const sized = (title: string, bytes: number) => {
      const url = `https://example.org/${encodeURIComponent(title)}.bw?`;
      const unpadded = { ...entry(title), config: { url } };
      return {
        entry: { ...unpadded, config: { url: url + "a".repeat(bytes - entryBytes(unpadded)) } },
      };
    };
    const largest = (title: string) => sized(title, maxCollectionTrackBytes);
    const many = (prefix: string, length: number) =>
      Array.from({ length }, (_, index) => largest(`${prefix}${index}`));

    // 499 of the largest tracks, a 1 KB one, and 5 KB with the starting Default tracks, which
    // count too, leave 14 KB of room.
    const starting = (await builtIn(alice(), "defaultTracks")).tracks
      .map(({ entry }) => entryBytes(entry))
      .reduce((sum, each) => sum + each, 0);
    expect(maxAccountTrackBytes).toBe(500 * maxCollectionTrackBytes);
    const first = await alice().create({ assembly: "hg38", name: "First", tracks: many("A", 200) });
    await alice().addTracks(first.id, { tracks: [...many("B", 199), sized("Small", 1_000)] });
    const second = await alice().create({
      assembly: "hg38",
      name: "Second",
      tracks: [...many("C", 100), sized("Filler", 5_000 - starting)],
    });
    const [held] = await own(alice());
    const small = held.tracks.find(({ entry }) => entry.base.title === "Small")!;

    const over = sized("Over", 14_001);
    const refused = { code: "LIMIT", message: expect.stringContaining("Remove tracks") };
    await expect(alice().addTracks(second.id, { tracks: [over] })).rejects.toMatchObject(refused);
    await expect(
      alice().create({ assembly: "hg38", name: "Third", tracks: [over] }),
    ).rejects.toMatchObject(refused);
    // What it replaces waits in Recently deleted, where it still counts.
    await expect(alice().replaceTracks(second.id, { tracks: [over] })).rejects.toMatchObject(
      refused,
    );
    await expect(
      alice().copyTracks(first.id, { to: second.id, trackIds: [held.tracks[0].id] }),
    ).rejects.toMatchObject(refused);
    await expect(
      alice().editTracks(first.id, {
        edits: [edit(small.id, { config: { set: largest("Small").entry.config } })],
      }),
    ).rejects.toMatchObject(refused);

    // A move adds no bytes, a track that just fits is kept, and other accounts have their own room.
    await alice().moveTracks(first.id, { to: second.id, trackIds: [held.tracks[0].id] });
    await alice().addTracks(second.id, { tracks: [sized("Fits", 14_000)] });
    await bob().create({ assembly: "hg38", name: "Bob's", tracks: [largest("Bob")] });

    const collections = await own(alice());
    expect(collections.map(({ name, tracks }) => [name, tracks.length])).toEqual([
      ["First", 399],
      ["Second", 103],
    ]);
    const bytes = collections.flatMap(({ tracks }) => tracks.map(({ entry }) => entryBytes(entry)));
    expect(bytes.reduce((sum, each) => sum + each, starting)).toBe(maxAccountTrackBytes);
  });

  it("rejects signed-out requests", async () => {
    await expect(as(null).list("hg38")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(as(null).create({ assembly: "hg38", name: "Study" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });
  describe("Recently deleted", () => {
    /** Mark what `ids` name as deleted `days` ago, as if time had passed. */
    async function deletedDaysAgo(
      days: number,
      { collectionId, trackId }: { collectionId?: string; trackId?: string },
    ) {
      const deletedAt = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      if (collectionId)
        await db
          .update(collectionsTable)
          .set({ deletedAt })
          .where(eq(collectionsTable.id, collectionId));
      if (trackId)
        await db
          .update(collectionTracksTable)
          .set({ deletedAt })
          .where(eq(collectionTracksTable.id, trackId));
    }

    it("keeps deleted collections and removed tracks out of every other operation", async () => {
      const study = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: [track("Liver"), track("Kidney")],
      });
      const other = await alice().create({ assembly: "hg38", name: "Other" });
      const [liver, kidney] = study.tracks;
      await alice().removeTracks(study.id, { trackIds: [liver.id] });

      expect(titles((await own(alice()))[0].tracks)).toEqual(["Kidney"]);
      expect(await alice().trash("hg38")).toMatchObject({
        collections: [],
        tracks: [
          { id: liver.id, collectionId: study.id, collectionName: "Study", entry: entry("Liver") },
        ],
      });
      for (const attempt of [
        () => alice().editTracks(study.id, { edits: [edit(liver.id, { base: { height: 20 } })] }),
        () => alice().copyTracks(study.id, { to: other.id, trackIds: [liver.id] }),
        () => alice().moveTracks(study.id, { to: other.id, trackIds: [liver.id] }),
      ])
        await expect(attempt()).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
      expect((await alice().removeTracks(study.id, { trackIds: [liver.id] })).removed).toEqual([]);

      await alice().remove(study.id);
      for (const attempt of [
        () => alice().rename(study.id, { name: "Gone" }),
        () => alice().remove(study.id),
        () => alice().addTracks(study.id, { tracks: [track("Lung")] }),
        () => alice().editTracks(study.id, { edits: [edit(kidney.id, { base: { height: 20 } })] }),
        () => alice().copyTracks(other.id, { to: study.id, trackIds: [] }),
      ])
        await expect(attempt()).rejects.toMatchObject({
          code: expect.stringMatching(/NOT_FOUND|INVALID_INPUT/),
        });
      expect((await own(alice())).map(({ name }) => name)).toEqual(["Other"]);
      // Bob sees none of it.
      expect(await bob().trash("hg38")).toEqual({ collections: [], tracks: [] });
    });

    it("restores tracks to their place, and collections with the tracks they held", async () => {
      const study = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: [track("Liver"), track("Kidney"), track("Heart")],
      });
      const [liver, kidney, heart] = study.tracks;
      await alice().removeTracks(study.id, { trackIds: [kidney.id] });
      await alice().remove(study.id);

      const { collections: restored } = await alice().restore({ collectionIds: [study.id] });
      expect(restored.map(({ name, tracks }) => [name, titles(tracks)])).toEqual([
        ["Study", ["Liver", "Heart"]],
      ]);
      // Kidney, removed on its own, still waits, and comes back to its place.
      expect((await alice().trash("hg38")).tracks.map(({ id }) => id)).toEqual([kidney.id]);
      await alice().restore({ trackIds: [kidney.id] });
      expect((await own(alice()))[0].tracks.map(({ id }) => id)).toEqual([
        liver.id,
        kidney.id,
        heart.id,
      ]);
      expect(await alice().trash("hg38")).toEqual({ collections: [], tracks: [] });
      // Bob can't restore Alice's.
      await alice().remove(study.id);
      expect(await bob().restore({ collectionIds: [study.id] })).toEqual({ collections: [] });
      expect(await own(alice())).toEqual([]);
    });

    it("counts deleted collections toward the account's limit until they're deleted forever", async () => {
      const made = [];
      for (let index = 0; index < maxCollections; index++)
        made.push(await alice().create({ assembly: "hg38", name: `Collection ${index}` }));
      await alice().remove(made[0].id);
      await expect(alice().create({ assembly: "hg38", name: "One more" })).rejects.toMatchObject({
        code: "LIMIT",
        message: expect.stringContaining("Recently deleted"),
      });

      // Deleting forever only what's deleted: a live collection named too stays.
      await alice().deleteForever({ collectionIds: [made[0].id, made[1].id] });
      await bob().deleteForever({ collectionIds: [made[2].id] });
      expect(await own(alice())).toHaveLength(maxCollections - 1);
      await expect(alice().create({ assembly: "hg38", name: "One more" })).resolves.toMatchObject({
        name: "One more",
      });
    });

    it("deletes tracks forever, and leaves out of the trash the tracks Undo of an add takes back", async () => {
      const study = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: [track("Liver"), track("Kidney")],
      });
      const [liver, kidney] = study.tracks;
      await alice().removeTracks(study.id, { trackIds: [liver.id] });
      await alice().removeTracks(study.id, { trackIds: [kidney.id], permanently: true });
      expect((await alice().trash("hg38")).tracks.map(({ id }) => id)).toEqual([liver.id]);

      await bob().deleteForever({ trackIds: [liver.id] });
      expect((await alice().trash("hg38")).tracks).toHaveLength(1);
      await alice().deleteForever({ trackIds: [liver.id] });
      expect(await alice().trash("hg38")).toEqual({ collections: [], tracks: [] });
      expect(await db.select().from(collectionTracksTable)).toHaveLength(0);
    });

    it("empties one assembly's Recently deleted, leaving other assemblies and users alone", async () => {
      const study = await alice().create({
        assembly: "hg38",
        name: "Study",
        tracks: [track("Liver"), track("Kidney")],
      });
      const gone = await alice().create({
        assembly: "hg38",
        name: "Gone",
        tracks: [track("Heart")],
      });
      const mouse = await alice().create({ assembly: "mm10", name: "Mouse" });
      const theirs = await bob().create({ assembly: "hg38", name: "Theirs" });
      await alice().removeTracks(study.id, { trackIds: [study.tracks[0].id] });
      await alice().remove(gone.id);
      await alice().remove(mouse.id);
      await bob().remove(theirs.id);

      expect(await alice().emptyTrash("hg38")).toEqual({ collections: 1, tracks: 1 });
      expect(await alice().trash("hg38")).toEqual({ collections: [], tracks: [] });
      expect((await own(alice())).map(({ name, tracks }) => [name, tracks.length])).toEqual([
        ["Study", 1],
      ]);
      expect((await alice().trash("mm10")).collections).toHaveLength(1);
      expect((await bob().trash("hg38")).collections).toHaveLength(1);
    });

    it("purges, for every user, what was deleted 30 days ago or more", async () => {
      const old = await alice().create({ assembly: "hg38", name: "Old", tracks: [track("Liver")] });
      const recent = await bob().create({
        assembly: "hg38",
        name: "Recent",
        tracks: [track("Kidney"), track("Lung")],
      });
      await alice().remove(old.id);
      await bob().remove(recent.id);
      await bob().restore({ collectionIds: [recent.id] });
      await bob().removeTracks(recent.id, { trackIds: recent.tracks.map(({ id }) => id) });
      await deletedDaysAgo(30, { collectionId: old.id, trackId: recent.tracks[0].id });
      await deletedDaysAgo(29, { trackId: recent.tracks[1].id });

      expect(await purgeCollectionsTrash(db)).toEqual({ collections: 1, tracks: 1 });
      expect(await alice().trash("hg38")).toEqual({ collections: [], tracks: [] });
      expect((await bob().trash("hg38")).tracks.map(({ id }) => id)).toEqual([recent.tracks[1].id]);
      expect(await purgeCollectionsTrash(db)).toEqual({ collections: 0, tracks: 0 });
    });
  });
});
