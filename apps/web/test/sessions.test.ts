import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createMemorySessionBus } from "../features/sessions/server/bus";
import { createSessionService } from "../features/sessions/server/service";
import { createSessions, maxRecentSaveIds } from "../features/sessions/server/sessions";
import type { SessionEvent } from "../features/sessions/syncSchema";
import type { SessionInput, SessionUpdate } from "../features/sessions/schema";
import { sessionsTable } from "../features/sessions/server/table";
import { createTestDatabase, snapshot, testServerUrl } from "./sessionFixtures";

// Real PostgreSQL with the committed migrations; see sessionFixtures.ts.
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: NodePgDatabase;

function as(userId: string | null) {
  return createSessions({ db, identity: { userId: async () => userId } });
}

function at(revision: number, input: SessionInput, saveId = crypto.randomUUID()): SessionUpdate {
  return { ...input, revision, saveId };
}

const alice = () => as("user_alice");
const bob = () => as("user_bob");

describe.skipIf(!testServerUrl)("saved sessions", () => {
  beforeAll(async () => {
    database = await createTestDatabase();
    db = database.connect();
  });

  afterAll(async () => {
    await database?.drop();
  });

  beforeEach(async () => {
    await db.delete(sessionsTable);
  });

  it("lists only the acting user's sessions, by name and without snapshots", async () => {
    const zebra = await alice().create({ name: "Zebra", snapshot: snapshot() });
    const apple = await alice().create({ name: "Apple", snapshot: snapshot() });
    await bob().create({ name: "Bob's", snapshot: snapshot() });

    expect(await alice().list()).toEqual([apple, zebra]);
    expect((await bob().list()).map(({ name }) => name)).toEqual(["Bob's"]);
  });

  it("rejects signed-out requests before reading or writing", async () => {
    const saved = await alice().create({ name: "Mine", snapshot: snapshot() });
    const anonymous = as(null);
    const input = { name: "Anonymous", snapshot: snapshot() };

    for (const attempt of [
      anonymous.create(input),
      anonymous.list(),
      anonymous.load(saved.id),
      anonymous.update(saved.id, at(1, input)),
      anonymous.remove(saved.id),
    ]) {
      await expect(attempt).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    }
    expect(await alice().list()).toEqual([saved]);
  });

  it("applies one concurrent edit and rejects stale revisions and assembly changes", async () => {
    const saved = await alice().create({ name: "Shared", snapshot: snapshot() });
    // Give the saved row a known earlier timestamp, even on a fast database.
    await db
      .update(sessionsTable)
      .set({ updatedAt: new Date(0) })
      .where(eq(sessionsTable.id, saved.id));
    const mouse = snapshot({ assembly: "mm10", region: { chromosome: "chr1", start: 0, end: 10 } });
    const [assemblyChange, ...writes] = await Promise.allSettled([
      alice().update(saved.id, at(1, { name: "Mouse", snapshot: mouse })),
      ...Array.from({ length: 10 }, (_, index) =>
        alice().update(saved.id, at(1, { name: `Tab ${index}`, snapshot: snapshot() })),
      ),
    ]);

    expect(assemblyChange).toMatchObject({
      status: "rejected",
      reason: { code: "ASSEMBLY_CHANGED" },
    });
    const applied = writes.flatMap((write) => (write.status === "fulfilled" ? [write.value] : []));
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({ id: saved.id, createdAt: saved.createdAt, revision: 2 });
    expect(applied[0].updatedAt.getTime()).toBeGreaterThan(0);
    const rejected = writes.flatMap((write) => (write.status === "rejected" ? [write.reason] : []));
    expect(rejected.map(({ code }) => code)).toEqual(Array(9).fill("CONFLICT"));
    expect(await alice().load(saved.id)).toMatchObject({
      name: applied[0].name,
      revision: 2,
      snapshot: { browser: { assembly: "hg38" } },
    });
  });

  it("applies concurrent retries once and refuses the same PUT after a newer edit", async () => {
    const saved = await alice().create({ name: "Draft", snapshot: snapshot() });
    const write = at(1, { name: "Edited", snapshot: snapshot({ fontSize: 20 }) });
    const [first, ...retries] = await Promise.all(
      Array.from({ length: 5 }, () => alice().update(saved.id, write)),
    );
    expect(first.revision).toBe(2);
    for (const retry of retries) {
      expect(retry).toEqual(first);
    }
    expect(await alice().load(saved.id)).toEqual({ ...first, snapshot: write.snapshot });

    const next = at(2, { name: "Newer", snapshot: snapshot({ fontSize: 30 }) });
    const newer = await alice().update(saved.id, next);
    await expect(alice().update(saved.id, write)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await alice().load(saved.id)).toEqual({ ...newer, snapshot: next.snapshot });
    expect(newer.revision).toBe(3);
  });

  it("recognizes a retried PATCH saveId in PostgreSQL even after an intervening write", async () => {
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions: alice(), bus });
    const created = await service.create({ name: "Postgres retry", snapshot: snapshot() });
    const clientA = crypto.randomUUID();
    const clientB = crypto.randomUUID();
    const saveA = crypto.randomUUID();
    const saveB = crypto.randomUUID();

    const regionA = { chromosome: "chr1", start: 100, end: 200 };
    const regionB = { chromosome: "chr3", start: 300, end: 400 };

    // Tab A writes region A (response lost), then Tab B writes region B.
    const first = await service.patch(created.id, {
      clientId: clientA,
      saveId: saveA,
      patch: { browser: { region: regionA } },
    });
    expect(first.revision).toBe(2);

    const second = await service.patch(created.id, {
      clientId: clientB,
      saveId: saveB,
      patch: { browser: { region: regionB } },
    });
    expect(second.revision).toBe(3);

    // A lost-response retry must preserve B and send no fresh update to either tab.
    const events: SessionEvent[] = [];
    const listener = new AbortController();
    await bus.subscribe(created.id, (event) => events.push(event), listener.signal);
    const retried = await service.patch(created.id, {
      clientId: clientA,
      saveId: saveA,
      patch: { browser: { region: regionA } },
    });
    expect(retried.revision).toBe(3);
    expect(retried.snapshot.browser.region).toEqual(regionB);
    expect((await service.load(created.id)).snapshot.browser.region).toEqual(regionB);
    expect(events).toEqual([]);
    listener.abort();

    // Caps recent_save_ids at `maxRecentSaveIds` (128), dropping the oldest once full.
    let currentRevision = 3;
    for (let i = 0; i < maxRecentSaveIds - 1; i++) {
      const next = await alice().commit(created.id, {
        name: "Postgres retry",
        snapshot: snapshot({ fontSize: 12 + (i % 10) }),
        revision: currentRevision,
        saveId: crypto.randomUUID(),
      });
      expect(next.applied).toBe(true);
      currentRevision = next.session.revision;
    }
    // `saveA` was pushed out after 128 newer writes (saveB + 127 more), while `saveB` is still kept.
    const keptB = await alice().commit(created.id, {
      name: "Should not apply",
      snapshot: snapshot({ fontSize: 99 }),
      revision: currentRevision,
      saveId: saveB,
    });
    expect(keptB.applied).toBe(false);

    const evictedA = await alice().commit(created.id, {
      name: "Evicted saveId applies again",
      snapshot: snapshot({ fontSize: 22 }),
      revision: currentRevision,
      saveId: saveA,
    });
    expect(evictedA.applied).toBe(true);
    expect(evictedA.session.revision).toBe(currentRevision + 1);

    await bus.close();
  });
});
