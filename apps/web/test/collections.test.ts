import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCollections } from "../features/collections/server/collections";
import {
  collectionTracksTable,
  collectionsTable,
  savedTracksTable,
} from "../features/collections/server/table";
import { maxCollections, type TrackEntry } from "../features/collections/schema";
import { createTestDatabase, testServerUrl } from "./sessionFixtures";

// Real PostgreSQL with the committed migrations; see sessionFixtures.ts.
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: NodePgDatabase;

function as(userId: string | null) {
  return createCollections({ db, identity: { userId: async () => userId } });
}
const alice = () => as("user_alice");
const bob = () => as("user_bob");

const entry = (title: string): TrackEntry => ({
  type: "bigwig",
  base: { title, display: "full", height: 50, color: "#2266aa" },
  config: { url: `https://example.org/${encodeURIComponent(title)}.bw` },
  metadata: { Assay: "DNase-seq" },
});
const libraryTrack = "encode-aggregate-signals::dnase";

async function saved(...titles: string[]) {
  const tracks = await alice().saveTracks({ assembly: "hg38", entries: titles.map(entry) });
  return tracks.map(({ id }) => id);
}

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
    await db.delete(savedTracksTable);
  });

  it("saves tracks for the acting user and lists them by assembly", async () => {
    const [liver] = await alice().saveTracks({ assembly: "hg38", entries: [entry("Liver")] });
    await alice().saveTracks({ assembly: "mm10", entries: [entry("Mouse")] });
    await bob().saveTracks({ assembly: "hg38", entries: [entry("Bob's")] });

    expect(liver).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      assembly: "hg38",
      entry: entry("Liver"),
      createdAt: expect.any(Date),
    });
    expect(await alice().list("hg38")).toEqual({ tracks: [liver], collections: [] });
  });

  it("creates a collection of saved and Library tracks, in the order given", async () => {
    const [liver, kidney] = await saved("Liver", "Kidney");

    const created = await alice().create({
      assembly: "hg38",
      name: "  Liver study ",
      trackIds: [kidney, libraryTrack, liver, kidney],
    });

    expect(created).toMatchObject({ name: "Liver study", trackIds: [kidney, libraryTrack, liver] });
    expect((await alice().list("hg38")).collections).toEqual([
      { ...created, updatedAt: expect.any(Date) },
    ]);
  });

  it("refuses tracks the user cannot load, or of another assembly", async () => {
    const [bobs] = (await bob().saveTracks({ assembly: "hg38", entries: [entry("Bob's")] })).map(
      ({ id }) => id,
    );
    const [mouse] = (await alice().saveTracks({ assembly: "mm10", entries: [entry("Mouse")] })).map(
      ({ id }) => id,
    );

    for (const trackId of [bobs, "encode-aggregate-signals::missing"]) {
      await expect(
        alice().create({ assembly: "hg38", name: "Mixed", trackIds: [trackId] }),
      ).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
    }
    await expect(
      alice().create({ assembly: "hg38", name: "Mixed", trackIds: [mouse] }),
    ).rejects.toMatchObject({ code: "ASSEMBLY_MISMATCH" });
    expect((await alice().list("hg38")).collections).toEqual([]);
  });

  it("adds only tracks a collection lacks and removes only those it has", async () => {
    const [liver, kidney] = await saved("Liver", "Kidney");
    const { id } = await alice().create({ assembly: "hg38", name: "Study", trackIds: [liver] });

    const added = await alice().addTracks(id, { trackIds: [liver, kidney] });
    expect(added).toMatchObject({ added: [kidney], skipped: [liver] });
    expect(added.collection.trackIds).toEqual([liver, kidney]);

    const removed = await alice().removeTracks(id, { trackIds: [liver, libraryTrack] });
    expect(removed).toMatchObject({ removed: [liver], collection: { trackIds: [kidney] } });
  });

  it("moves tracks between collections at once, leaving tracks the target has", async () => {
    const [liver, kidney] = await saved("Liver", "Kidney");
    const from = await alice().create({
      assembly: "hg38",
      name: "From",
      trackIds: [liver, kidney, libraryTrack],
    });
    const to = await alice().create({ assembly: "hg38", name: "To", trackIds: [kidney] });

    const moved = await alice().moveTracks(from.id, {
      to: to.id,
      trackIds: [kidney, libraryTrack],
    });

    expect(moved.from.trackIds).toEqual([liver]);
    expect(moved.to.trackIds).toEqual([kidney, libraryTrack]);
    await expect(
      alice().moveTracks(from.id, { to: to.id, trackIds: [kidney] }),
    ).rejects.toMatchObject({ code: "TRACK_NOT_FOUND" });
    const mouse = await alice().create({ assembly: "mm10", name: "Mouse" });
    await expect(
      alice().moveTracks(from.id, { to: mouse.id, trackIds: [liver] }),
    ).rejects.toMatchObject({ code: "ASSEMBLY_MISMATCH" });
    expect((await alice().list("hg38")).collections.map(({ trackIds }) => trackIds)).toEqual([
      [liver],
      [kidney, libraryTrack],
    ]);
  });

  it("takes deleted tracks out of every collection, and keeps tracks of a deleted collection", async () => {
    const [liver, kidney] = await saved("Liver", "Kidney");
    const first = await alice().create({ assembly: "hg38", name: "A", trackIds: [liver, kidney] });
    await alice().create({ assembly: "hg38", name: "B", trackIds: [liver, libraryTrack] });

    expect(await alice().deleteTracks({ ids: [liver] })).toEqual([liver]);
    await alice().remove(first.id);

    const { tracks, collections } = await alice().list("hg38");
    expect(tracks.map(({ id }) => id)).toEqual([kidney]);
    expect(collections.map(({ name, trackIds }) => [name, trackIds])).toEqual([
      ["B", [libraryTrack]],
    ]);
  });

  it("hides another user's collections and tracks from every operation", async () => {
    const [liver] = await saved("Liver");
    const { id } = await alice().create({ assembly: "hg38", name: "Mine", trackIds: [liver] });
    const other = await bob().create({ assembly: "hg38", name: "Bob's" });

    for (const attempt of [
      () => bob().rename(id, { name: "Taken" }),
      () => bob().remove(id),
      () => bob().addTracks(id, { trackIds: [libraryTrack] }),
      () => bob().removeTracks(id, { trackIds: [liver] }),
      () => bob().moveTracks(id, { to: other.id, trackIds: [liver] }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    expect(await bob().deleteTracks({ ids: [liver] })).toEqual([]);
    expect((await alice().list("hg38")).collections).toMatchObject([
      { name: "Mine", trackIds: [liver] },
    ]);
  });

  it("refuses a collection past the limit", async () => {
    for (let index = 0; index < maxCollections; index++) {
      await alice().create({ assembly: "hg38", name: `Collection ${index}` });
    }
    await expect(alice().create({ assembly: "hg38", name: "One more" })).rejects.toMatchObject({
      code: "LIMIT",
    });
  });

  it("rejects signed-out requests", async () => {
    await expect(as(null).list("hg38")).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    await expect(
      as(null).saveTracks({ assembly: "hg38", entries: [entry("Liver")] }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
