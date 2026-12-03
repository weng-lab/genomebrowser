import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCollections } from "../features/collections/server/collections";
import {
  addTracksToSession,
  deleteSavedTracks,
  type CollectionSessions,
} from "../features/collections/server/sessionTracks";
import {
  collectionTracksTable,
  collectionsTable,
  savedTracksTable,
} from "../features/collections/server/table";
import type { TrackEntry } from "../features/collections/schema";
import { maxSessionTracks } from "../features/sessions/schema";
import { createMemorySessionBus } from "../features/sessions/server/bus";
import { createSessionService } from "../features/sessions/server/service";
import { createSessions } from "../features/sessions/server/sessions";
import { sessionsTable } from "../features/sessions/server/table";
import type { SessionSnapshot } from "../features/sessions/snapshot";
import { createTestDatabase, snapshot, testServerUrl } from "./sessionFixtures";

// Real PostgreSQL with the committed migrations; see sessionFixtures.ts.
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: NodePgDatabase;

function as(userId: string): CollectionSessions {
  const identity = { userId: async () => userId };
  return {
    collections: createCollections({ db, identity }),
    sessions: createSessionService({
      sessions: createSessions({ db, identity }),
      bus: createMemorySessionBus(),
    }),
  };
}
const alice = () => as("user_alice");
const bob = () => as("user_bob");

const entry = (title: string): TrackEntry => ({
  type: "bigwig",
  base: { title, display: "full", height: 50, color: "#2266aa" },
  config: { url: "YOUR_URL_HERE" },
  metadata: { Assay: "DNase-seq" },
});
const dnase = "encode-aggregate-signals::dnase";

async function saveTracks(...titles: string[]) {
  const saved = await alice().collections.saveTracks({
    assembly: "hg38",
    entries: titles.map(entry),
  });
  return saved.map(({ id }) => id);
}

async function session(tracks: SessionSnapshot["tracks"] = snapshot().tracks) {
  const { id } = await alice().sessions.create({
    name: "Liver review",
    snapshot: { ...snapshot(), tracks },
  });
  return id;
}

const trackIds = async (id: string) =>
  (await alice().sessions.load(id)).snapshot.tracks.map(({ base }) => base.id);

describe.skipIf(!testServerUrl)("collections and sessions", () => {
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
    await db.delete(sessionsTable);
  });

  it("adds saved and Library tracks below a session's tracks, under their IDs", async () => {
    const [liver] = await saveTracks("Liver enhancers");
    const id = await session();

    const summary = await addTracksToSession(alice(), id, { trackIds: [liver, dnase] });

    expect(summary).toEqual({ added: [liver, dnase], skipped: [], replaced: [] });
    const { tracks } = (await alice().sessions.load(id)).snapshot;
    expect(tracks.slice(2)).toEqual([
      {
        type: "bigwig",
        base: { ...entry("Liver enhancers").base, id: liver },
        config: { url: "YOUR_URL_HERE" },
        source: "user",
        metadata: { Assay: "DNase-seq" },
      },
      expect.objectContaining({ base: expect.objectContaining({ id: dnase }), source: "host" }),
    ]);
  });

  it("skips tracks the session has, or resets them in place", async () => {
    const [liver, kidney] = await saveTracks("Liver", "Kidney");
    const id = await session();
    await addTracksToSession(alice(), id, { trackIds: [liver] });
    const edited = (await alice().sessions.load(id)).snapshot;
    await alice().sessions.mutate(id, ({ name }) => ({
      ok: true,
      name,
      snapshot: {
        ...edited,
        tracks: edited.tracks.map((track) =>
          track.base.id === liver ? { ...track, base: { ...track.base, title: "Renamed" } } : track,
        ),
      },
      value: undefined,
    }));

    expect(await addTracksToSession(alice(), id, { trackIds: [liver, kidney] })).toEqual({
      added: [kidney],
      skipped: [liver],
      replaced: [],
    });
    const titleOf = async (trackId: string) =>
      (await alice().sessions.load(id)).snapshot.tracks.find(({ base }) => base.id === trackId)
        ?.base.title;
    expect(await titleOf(liver)).toBe("Renamed");

    expect(
      await addTracksToSession(alice(), id, { trackIds: [liver], onExisting: "replace" }),
    ).toEqual({ added: [], skipped: [], replaced: [liver] });
    expect(await titleOf(liver)).toBe("Liver");
    expect(await trackIds(id)).toEqual(["signal", "ruler", liver, kidney]);
  });

  it("adds none when the session lacks room for every new track", async () => {
    const [liver] = await saveTracks("Liver");
    const full = Array.from({ length: maxSessionTracks - 1 }, (_, index) => ({
      ...snapshot().tracks[0],
      base: { ...snapshot().tracks[0].base, id: `signal-${index}` },
    }));
    const id = await session(full);

    await expect(
      addTracksToSession(alice(), id, { trackIds: [liver, dnase] }),
    ).rejects.toMatchObject({ code: "LIMIT" });
    expect(await trackIds(id)).toHaveLength(maxSessionTracks - 1);
  });

  it("refuses another user's session and tracks", async () => {
    const [liver] = await saveTracks("Liver");
    const id = await session();

    await expect(addTracksToSession(bob(), id, { trackIds: [dnase] })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const { id: bobs } = await bob().sessions.create({ name: "Bob's", snapshot: snapshot() });
    await expect(addTracksToSession(bob(), bobs, { trackIds: [liver] })).rejects.toMatchObject({
      code: "TRACK_NOT_FOUND",
    });
  });

  it("deletes saved tracks from every collection and session that has them", async () => {
    const [liver, kidney] = await saveTracks("Liver", "Kidney");
    const { id: study } = await alice().collections.create({
      assembly: "hg38",
      name: "Study",
      trackIds: [liver, kidney],
    });
    const first = await session();
    const second = await session();
    const untouched = await session();
    await addTracksToSession(alice(), first, { trackIds: [liver, kidney] });
    await addTracksToSession(alice(), second, { trackIds: [liver] });
    await alice().sessions.mutate(second, ({ name, snapshot }) => ({
      ok: true,
      name,
      snapshot: { ...snapshot, pinnedTrackIds: [liver, "ruler"] },
      value: undefined,
    }));
    const untouchedRevision = (await alice().sessions.load(untouched)).revision;

    const deleted = await deleteSavedTracks(alice(), { ids: [liver] });

    expect(deleted.ids).toEqual([liver]);
    expect(deleted.sessionIds.toSorted()).toEqual([first, second].toSorted());
    expect(await trackIds(first)).toEqual(["signal", "ruler", kidney]);
    expect(await trackIds(second)).toEqual(["signal", "ruler"]);
    expect((await alice().sessions.load(second)).snapshot.pinnedTrackIds).toEqual(["ruler"]);
    expect((await alice().sessions.load(untouched)).revision).toBe(untouchedRevision);
    expect(
      (await alice().collections.list("hg38")).collections.find(({ id }) => id === study)?.trackIds,
    ).toEqual([kidney]);
  });
});
