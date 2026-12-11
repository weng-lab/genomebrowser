import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCollections } from "../features/collections/server/collections";
import { collectionTracksTable, collectionsTable } from "../features/collections/server/table";
import { maxTrackMetadataBytes } from "../features/browser/trackMetadata";
import {
  defaultCollectionName,
  entryBytes,
  maxAccountTrackBytes,
  maxCollections,
  maxCollectionTrackBytes,
  maxCollectionTracks,
  maxTracksPerRequest,
} from "../features/collections/schema";
import type { TrackEntry } from "../features/collections/schema";
import { createTestDatabase, testServerUrl } from "./sessionFixtures";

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
const titles = (tracks: { entry: TrackEntry }[]) => tracks.map(({ entry }) => entry.base.title);
const dnase = "encode-aggregate-signals::dnase";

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
    await alice().create({ assembly: "mm10", name: "Mouse" });
    await bob().create({ assembly: "hg38", name: "Bob's" });

    expect(study).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      assembly: "hg38",
      name: "Liver study",
      isDefault: false,
      tracks: [
        { id: expect.stringMatching(/^[0-9a-f-]{36}$/), entry: entry("Liver") },
        { id: expect.stringMatching(/^[0-9a-f-]{36}$/), entry: entry("Kidney") },
      ],
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(await alice().list("hg38")).toEqual({ collections: [study] });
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

    const edited = await alice().editTrack(first.id, first.tracks[0].id, {
      entry: entry("Liver", "#cc0000"),
    });

    expect(edited.tracks).toEqual([
      { id: first.tracks[0].id, entry: entry("Liver", "#cc0000") },
      { id: added[0], entry: entry("Liver") },
    ]);
    const [, copy] = (await alice().list("hg38")).collections;
    expect(copy.tracks).toEqual([{ id: expect.any(String), entry: entry("Liver") }]);
    expect(copy.tracks[0].id).not.toBe(first.tracks[0].id);
  });

  it("keeps the Library origin of copied tracks, and refuses unknown or other-assembly ones", async () => {
    const { id } = await alice().create({ assembly: "hg38", name: "Signals" });

    const { collection } = await alice().addTracks(id, {
      tracks: [{ entry: entry("DNase"), origin: dnase }],
    });

    expect(collection.tracks).toMatchObject([{ entry: entry("DNase"), origin: dnase }]);
    await expect(
      alice().addTracks(id, {
        tracks: [{ entry: entry("Gone"), origin: "encode-aggregate-signals::missing" }],
      }),
    ).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
    await expect(
      alice().create({
        assembly: "mm10",
        name: "Mouse",
        tracks: [{ entry: entry("DNase"), origin: dnase }],
      }),
    ).rejects.toMatchObject({ code: "ASSEMBLY_MISMATCH" });
  });

  it("saves to one default collection per assembly, made on first use, kept through a rename, and made again after a delete", async () => {
    const [one, two] = await Promise.all([
      alice().saveTracks({ assembly: "hg38", tracks: [track("Liver")] }),
      alice().saveTracks({ assembly: "hg38", tracks: [track("Kidney")] }),
    ]);
    expect(one.collection.id).toBe(two.collection.id);
    expect(two.collection).toMatchObject({ name: defaultCollectionName, isDefault: true });

    await alice().rename(one.collection.id, { name: "Inbox" });
    const renamed = await alice().saveTracks({ assembly: "hg38", tracks: [track("Heart")] });
    expect(renamed.collection).toMatchObject({ id: one.collection.id, name: "Inbox" });
    expect(titles(renamed.collection.tracks).toSorted()).toEqual(["Heart", "Kidney", "Liver"]);

    const mouse = await alice().saveTracks({ assembly: "mm10", tracks: [track("Mouse")] });
    expect(mouse.collection.id).not.toBe(one.collection.id);

    await alice().remove(one.collection.id);
    const again = await alice().saveTracks({ assembly: "hg38", tracks: [track("Lung")] });
    expect(again.collection).toMatchObject({ name: defaultCollectionName, isDefault: true });
    expect(titles(again.collection.tracks)).toEqual(["Lung"]);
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

  it("removes only tracks a collection has, and deletes a collection with its tracks", async () => {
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
    expect((await alice().list("hg38")).collections.map(({ name }) => name)).toEqual(["Other"]);
    expect(await db.select().from(collectionTracksTable)).toHaveLength(1);
  });

  it("hides another user's collections from every operation", async () => {
    const mine = await alice().create({ assembly: "hg38", name: "Mine", tracks: [track("Liver")] });
    const other = await bob().create({ assembly: "hg38", name: "Bob's" });
    const [liver] = mine.tracks.map(({ id }) => id);

    for (const attempt of [
      () => bob().rename(mine.id, { name: "Taken" }),
      () => bob().remove(mine.id),
      () => bob().addTracks(mine.id, { tracks: [track("Kidney")] }),
      () => bob().editTrack(mine.id, liver, { entry: entry("Taken") }),
      () => bob().removeTracks(mine.id, { trackIds: [liver] }),
      () => bob().copyTracks(mine.id, { to: other.id, trackIds: [liver] }),
      () => bob().moveTracks(other.id, { to: mine.id, trackIds: [liver] }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect((await alice().list("hg38")).collections).toEqual([mine]);
  });

  it("refuses collections and tracks past the limits", async () => {
    const batch = Array.from({ length: maxTracksPerRequest }, (_, index) => track(`T${index}`));
    const full = await alice().create({ assembly: "hg38", name: "Full", tracks: batch });
    while ((await alice().list("hg38")).collections[0].tracks.length < maxCollectionTracks) {
      const room = maxCollectionTracks - (await alice().list("hg38")).collections[0].tracks.length;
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
    await expect(
      alice().saveTracks({ assembly: "hg38", tracks: [track("Liver")] }),
    ).rejects.toMatchObject({ code: "LIMIT" });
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
      alice().saveTracks({ assembly: "hg38", tracks: [{ entry: notes }] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      alice().editTrack(study.id, study.tracks[0].id, { entry: longUrl }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });

    const { collections } = await alice().list("hg38");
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

    // 499 of the largest tracks, a 1 KB one, and a 5 KB one leave 14 KB of room.
    expect(maxAccountTrackBytes).toBe(500 * maxCollectionTrackBytes);
    const first = await alice().create({ assembly: "hg38", name: "First", tracks: many("A", 200) });
    await alice().addTracks(first.id, { tracks: [...many("B", 199), sized("Small", 1_000)] });
    const second = await alice().create({
      assembly: "hg38",
      name: "Second",
      tracks: [...many("C", 100), sized("Filler", 5_000)],
    });
    const [held] = (await alice().list("hg38")).collections;
    const small = held.tracks.find(({ entry }) => entry.base.title === "Small")!;

    const over = sized("Over", 14_001);
    const refused = { code: "LIMIT", message: expect.stringContaining("Remove tracks") };
    await expect(alice().addTracks(second.id, { tracks: [over] })).rejects.toMatchObject(refused);
    await expect(
      alice().create({ assembly: "hg38", name: "Third", tracks: [over] }),
    ).rejects.toMatchObject(refused);
    await expect(alice().saveTracks({ assembly: "hg38", tracks: [over] })).rejects.toMatchObject(
      refused,
    );
    await expect(
      alice().copyTracks(first.id, { to: second.id, trackIds: [held.tracks[0].id] }),
    ).rejects.toMatchObject(refused);
    await expect(alice().editTrack(first.id, small.id, largest("Small"))).rejects.toMatchObject(
      refused,
    );

    // A move adds no bytes, a track that just fits is kept, and other accounts have their own room.
    await alice().moveTracks(first.id, { to: second.id, trackIds: [held.tracks[0].id] });
    await alice().addTracks(second.id, { tracks: [sized("Fits", 14_000)] });
    await bob().create({ assembly: "hg38", name: "Bob's", tracks: [largest("Bob")] });

    const { collections } = await alice().list("hg38");
    expect(collections.map(({ name, tracks }) => [name, tracks.length])).toEqual([
      ["First", 399],
      ["Second", 103],
    ]);
    const bytes = collections.flatMap(({ tracks }) => tracks.map(({ entry }) => entryBytes(entry)));
    expect(bytes.reduce((sum, each) => sum + each, 0)).toBe(maxAccountTrackBytes);
  });

  it("rejects signed-out requests", async () => {
    await expect(as(null).list("hg38")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(
      as(null).saveTracks({ assembly: "hg38", tracks: [track("Liver")] }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
