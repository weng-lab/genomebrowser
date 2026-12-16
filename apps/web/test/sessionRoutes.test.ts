import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
// Import first: it configures Clerk offline before the app's server modules load.
import { signIn as as } from "./clerkServer";
import { createTestDatabase, snapshot, testServerUrl } from "./sessionFixtures";

// The proxy, Clerk verification, route handlers, session operations, and PostgreSQL
// are real; Clerk users sign in with locally signed session tokens.

const collection = await import("../app/api/sessions/route");
const single = await import("../app/api/sessions/[id]/route");

function body(value: unknown, init: RequestInit = {}) {
  return new Request("http://localhost/api/sessions", {
    method: "POST",
    body: typeof value === "string" ? value : JSON.stringify(value),
    ...init,
  });
}
function params(id: string) {
  return { params: Promise.resolve({ id }) };
}
const create = (value: unknown) => collection.POST(body(value));
const load = (id: string) => single.GET(new Request("http://localhost"), params(id));
const update = (id: string, value: unknown) =>
  single.PUT(body(value, { method: "PUT" }), params(id));
const patch = (id: string, value: unknown) =>
  single.PATCH(body(value, { method: "PATCH" }), params(id));
const remove = (id: string) => single.DELETE(new Request("http://localhost"), params(id));

describe.skipIf(!testServerUrl)("session routes", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase();
    vi.stubEnv("DATABASE_URL", database.url);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await database?.drop();
  });

  it("creates, lists, loads, saves, and deletes the acting user's sessions", async () => {
    await as("user_alice");
    const grouped = {
      ...snapshot(),
      trackSets: [
        {
          id: "signals",
          title: "Signals",
          trackIds: ["signal"],
          visible: true,
          allowTrackTransfer: false,
        },
      ],
      hiddenTrackIds: ["signal"],
    };
    const created = await create({ name: "  Promoter scan ", snapshot: grouped });
    expect(created.status).toBe(200);
    expect(created.headers.get("cache-control")).toBe("no-store");
    const session = await created.json();
    expect(session).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "Promoter scan",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      revision: 1,
      assembly: "hg38",
      trackCount: snapshot().tracks.length,
    });

    expect(await (await collection.GET()).json()).toEqual([session]);
    expect(await (await load(session.id)).json()).toEqual({ ...session, snapshot: grouped });

    const edited = snapshot({ region: { chromosome: "chr3", start: 10, end: 20 }, highlights: [] });
    edited.tracks.reverse();
    edited.pinnedTrackIds = [];
    const write = { name: "Renamed", snapshot: edited, revision: 1, saveId: crypto.randomUUID() };
    const saved = await update(session.id, write);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      id: session.id,
      name: "Renamed",
      revision: 2,
      createdAt: session.createdAt,
    });
    expect(await (await load(session.id)).json()).toMatchObject({
      name: "Renamed",
      snapshot: edited,
      revision: 2,
    });
    expect(await (await update(session.id, write)).json()).toMatchObject({ revision: 2 });
    const stale = await update(session.id, { ...write, saveId: crypto.randomUUID() });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "CONFLICT" });

    expect((await remove(session.id)).status).toBe(204);
    const missing = await update(session.id, { ...write, revision: 2 });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ code: "NOT_FOUND", message: "Session not found" });
    expect((await load(session.id)).status).toBe(404);
    expect((await remove(session.id)).status).toBe(404);
    expect(await (await collection.GET()).json()).toEqual([]);
  });

  it("rejects duplicate track IDs on create, replace and patch without saving a revision", async () => {
    await as("user_alice");
    const original = snapshot();
    const tracks = [...original.tracks, original.tracks[0]];
    const invalid = { name: "Duplicate", snapshot: { ...original, tracks } };
    const { id } = await (await create({ name: "Original", snapshot: original })).json();

    for (const response of [
      await create(invalid),
      await update(id, { ...invalid, revision: 1, saveId: crypto.randomUUID() }),
      await patch(id, {
        clientId: crypto.randomUUID(),
        saveId: crypto.randomUUID(),
        patch: { tracks },
      }),
    ]) {
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "INVALID_INPUT" });
    }
    expect(await (await load(id)).json()).toMatchObject({
      revision: 1,
      name: "Original",
      snapshot: original,
    });
  });

  it("keeps each user's sessions private and rejects signed-out requests", async () => {
    await as("user_alice");
    const { id } = await (await create({ name: "Private", snapshot: snapshot() })).json();

    await as("user_bob");
    expect(await (await collection.GET()).json()).toEqual([]);
    for (const response of [
      await load(id),
      await update(id, {
        name: "Taken",
        snapshot: snapshot(),
        revision: 1,
        saveId: crypto.randomUUID(),
      }),
      await patch(id, {
        clientId: crypto.randomUUID(),
        saveId: crypto.randomUUID(),
        patch: { name: "Taken" },
      }),
      await remove(id),
    ]) {
      expect(response.status).toBe(404);
    }

    await as(null);
    const signedOut = await collection.GET();
    expect(signedOut.status).toBe(401);
    expect(await signedOut.json()).toMatchObject({ code: "UNAUTHENTICATED" });
    const signedOutPatch = await patch(id, "{not json");
    expect(signedOutPatch.status).toBe(401);
    expect(await signedOutPatch.json()).toMatchObject({ code: "UNAUTHENTICATED" });

    await as("user_alice");
    expect(await (await load(id)).json()).toMatchObject({
      name: "Private",
      revision: 1,
      snapshot: snapshot(),
    });
  });

  it("rejects an owner in the request, invalid bodies, oversized bodies, and assembly changes", async () => {
    await as("user_alice");
    const owned = await create({ name: "Mine", owner: "user_bob", snapshot: snapshot() });
    expect(owned.status).toBe(400);
    expect(await owned.json()).toMatchObject({ code: "INVALID_INPUT" });
    expect((await create("{not json")).status).toBe(400);
    expect((await create({ name: " ", snapshot: snapshot() })).status).toBe(400);

    const large = { name: "Large", snapshot: snapshot(), padding: "x".repeat(1_000_001) };
    const declared = await collection.POST(
      body(large, { headers: { "Content-Length": String(JSON.stringify(large).length) } }),
    );
    expect(declared.status).toBe(400);
    expect(await declared.json()).toEqual({
      code: "INVALID_INPUT",
      message: "Sessions are limited to 1 MB",
    });
    // A streamed body has no declared length; its size is counted as it arrives.
    const bytes = new TextEncoder().encode(JSON.stringify(large));
    const streamed = await collection.POST(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        body: new ReadableStream({
          start(controller) {
            for (let start = 0; start < bytes.length; start += 65_536) {
              controller.enqueue(bytes.slice(start, start + 65_536));
            }
            controller.close();
          },
        }),
        duplex: "half",
      } as RequestInit),
    );
    expect(await streamed.json()).toMatchObject({ message: "Sessions are limited to 1 MB" });

    const { id } = await (await create({ name: "Human", snapshot: snapshot() })).json();
    const unversioned = await update(id, { name: "Human", snapshot: snapshot() });
    expect(unversioned.status).toBe(400);
    const invalid = await update(id, {
      name: "Invalid region",
      revision: 1,
      saveId: crypto.randomUUID(),
      snapshot: { ...snapshot(), browser: { ...snapshot().browser, region: null } },
    });
    expect(invalid.status).toBe(400);
    const changed = await update(id, {
      name: "Human",
      snapshot: snapshot({ assembly: "mm10" }),
      revision: 1,
      saveId: crypto.randomUUID(),
    });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ code: "ASSEMBLY_CHANGED" });
    expect(await (await load(id)).json()).toMatchObject({ name: "Human", revision: 1 });
    expect((await load("not-a-uuid")).status).toBe(404);
  });
});
