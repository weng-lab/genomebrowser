import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { countingProxy } from "../redisProxy";
import { createRedisConnection, type RedisConnection } from "../../platform/server/redis";
import { createStores } from "../../features/browser/assemblies";
import { browserCommands } from "../../features/browser/commands";
import { runServerStateCommand } from "../../features/mcp/server/stateCommands";
import {
  createMemorySessionBus,
  createRedisSessionBus,
  type SessionBus,
  type SharedRedisConnection,
} from "../../features/sessions/server/bus";
import { openSessionEventStream } from "../../features/sessions/server/http";
import { createSessionService } from "../../features/sessions/server/service";
import { SessionError, type Sessions } from "../../features/sessions/server/sessions";
import type { SavedSession, SessionInput, SessionUpdate } from "../../features/sessions/schema";
import { sessionSnapshotSchema, type SessionSnapshot } from "../../features/sessions/snapshot.ts";
import { runBrowserCommands } from "../../platform/commands";
import { applyRemoteSnapshot, restore, snapshot } from "../../features/sessions/storeSnapshot";
import {
  diffSessionPatch,
  sessionEventSchema,
  syncKey,
  type SessionEvent,
} from "../../features/sessions/syncSchema";
import { testNamespace, testRedisUrl } from "../redis";

const runStateCommand = (
  service: ReturnType<typeof createSessionService>,
  sessionId: string,
  name: string,
  params: unknown,
  signal?: AbortSignal,
) => {
  const command = browserCommands.find(
    (candidate) => candidate.name === name && candidate.target === "state",
  );
  if (command?.target !== "state") throw new Error(`Unknown state command: ${name}`);
  return runServerStateCommand(service, sessionId, command, params, signal);
};

// Exercise live subscribers and revision conflicts offline. The PostgreSQL tests cover save-ID retries.
function createMemorySessions(): Sessions {
  const rows = new Map<string, SavedSession>();
  const meta = ({ snapshot: _snapshot, ...session }: SavedSession) => session;

  function write(id: string, input: SessionUpdate): SavedSession {
    const row = rows.get(id);
    if (!row) throw new SessionError("NOT_FOUND", "Session not found");
    if (row.revision !== input.revision) throw new SessionError("CONFLICT", "Conflict");
    const parsed = sessionSnapshotSchema.parse(input.snapshot);
    const next: SavedSession = {
      ...row,
      name: input.name,
      snapshot: parsed,
      revision: row.revision + 1,
      trackCount: parsed.tracks.length,
      updatedAt: new Date(),
    };
    rows.set(id, next);
    return next;
  }

  return {
    async create(input: SessionInput) {
      const id = crypto.randomUUID();
      const now = new Date();
      const parsed = sessionSnapshotSchema.parse(input.snapshot);
      const row: SavedSession = {
        id,
        name: input.name,
        createdAt: now,
        updatedAt: now,
        revision: 1,
        assembly: parsed.browser.assembly,
        trackCount: parsed.tracks.length,
        snapshot: parsed,
      };
      rows.set(id, row);
      return meta(row);
    },
    async list() {
      return [...rows.values()].map(meta).sort((a, b) => a.name.localeCompare(b.name));
    },
    async load(id) {
      const row = rows.get(id);
      if (!row) throw new SessionError("NOT_FOUND", "Session not found");
      return row;
    },
    async update(id, input: SessionUpdate) {
      return meta(write(id, input));
    },
    async commit(id, input: SessionUpdate) {
      return { session: write(id, input), applied: true };
    },
    async remove(id) {
      if (!rows.delete(id)) throw new SessionError("NOT_FOUND", "Session not found");
    },
    async authorize(id) {
      if (!rows.has(id)) throw new SessionError("NOT_FOUND", "Session not found");
    },
  };
}

function defaultSnapshot(): SessionSnapshot {
  return snapshot(createStores("hg38")!);
}

function createEventCollector() {
  const queue: SessionEvent[] = [];
  const waiters: ((event: SessionEvent) => void)[] = [];
  return {
    push(event: SessionEvent) {
      const waiter = waiters.shift();
      if (waiter) waiter(event);
      else queue.push(event);
    },
    next(): Promise<SessionEvent> {
      const queued = queue.shift();
      if (queued) return Promise.resolve(queued);
      return new Promise<SessionEvent>((resolve) => {
        waiters.push(resolve);
      });
    },
  };
}

it("accepts revision hints from a newer build without forwarding unknown fields", () => {
  const hint = { type: "updated", revision: 2, saveId: crypto.randomUUID() };
  expect(sessionEventSchema.parse(hint)).toEqual({ type: "updated", revision: 2 });
  expect(sessionEventSchema.safeParse({ ...hint, revision: -1 }).success).toBe(false);
  expect(sessionEventSchema.safeParse({ type: "unknown" }).success).toBe(false);
});

describe("live session sync (SessionService + MemorySessionBus)", () => {
  it("merges concurrent patches and broadcasts lightweight revision hints", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });

    const created = await service.create({ name: "Live test", snapshot: defaultSnapshot() });
    const loaded = await service.load(created.id);
    expect(loaded.revision).toBe(1);

    // Subscribe two tabs at revision 1.
    const tabA = new AbortController();
    const tabB = new AbortController();
    const eventsA = createEventCollector();
    const eventsB = createEventCollector();
    await service.subscribe(created.id, eventsA.push, tabA.signal, { sinceRevision: 1 });
    await service.subscribe(created.id, eventsB.push, tabB.signal, { sinceRevision: 1 });

    const clientA = crypto.randomUUID();
    const clientB = crypto.randomUUID();
    const nextA = eventsA.next();
    const nextB = eventsB.next();

    // Tab A changes fontSize; Tab B renames concurrently.
    const [patchedA, patchedB] = await Promise.all([
      service.patch(created.id, {
        clientId: clientA,
        saveId: crypto.randomUUID(),
        patch: { browser: { fontSize: 16 } },
      }),
      service.patch(created.id, {
        clientId: clientB,
        saveId: crypto.randomUUID(),
        patch: { name: "Renamed live" },
      }),
    ]);

    expect([patchedA.revision, patchedB.revision].sort((a, b) => a - b)).toEqual([2, 3]);
    const final = await service.load(created.id);
    expect(final.name).toBe("Renamed live");
    expect(final.snapshot.browser.fontSize).toBe(16);

    // Both subscribers receive lightweight revision hints (no snapshot payload).
    const [evtA, evtB] = await Promise.all([nextA, nextB]);
    expect(evtA).toMatchObject({ type: "updated", revision: expect.any(Number) });
    expect("session" in evtA).toBe(false);
    expect(evtB.type).toBe("updated");

    // Catch-up subscription sends a revision hint when `sinceRevision` is behind.
    const lateTab = new AbortController();
    const lateEvents = createEventCollector();
    await service.subscribe(created.id, lateEvents.push, lateTab.signal, { sinceRevision: 1 });
    expect(await lateEvents.next()).toEqual({ type: "updated", revision: 3 });

    // Deleting notifies open subscribers immediately.
    const deleteNotice = lateEvents.next();
    await service.remove(created.id);
    expect(await deleteNotice).toEqual({ type: "deleted", sessionId: created.id });

    tabA.abort();
    tabB.abort();
    lateTab.abort();
    await bus.close();
  });

  it("saves no revision and sends no hint when a state command changes nothing", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const created = await service.create({ name: "Unchanged", snapshot: defaultSnapshot() });
    const { region } = (await service.load(created.id)).snapshot.browser;

    const tab = new AbortController();
    const events = createEventCollector();
    await service.subscribe(created.id, events.push, tab.signal, { sinceRevision: 1 });

    expect(await runStateCommand(service, created.id, "set_region", { region })).toMatchObject({
      ok: true,
    });
    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "title", direction: "ascending" }],
      }),
    ).toMatchObject({
      ok: true,
      value: { tracks: [{ id: "ruler" }, { id: "genes" }, { id: "ccres" }] },
    });
    // Removing a field from a track with no metadata adds no empty record to save.
    expect(
      await runStateCommand(service, created.id, "set_track_metadata", {
        trackIds: ["genes"],
        remove: ["Status"],
      }),
    ).toMatchObject({ ok: true, value: { tracks: [{ id: "genes", metadata: {} }] } });
    expect((await service.load(created.id)).revision).toBe(1);

    // The first hint the tab sees is for the first real change.
    const next = events.next();
    await runStateCommand(service, created.id, "set_region", {
      region: { chromosome: "chr7", start: 100, end: 500 },
    });
    expect(await next).toEqual({ type: "updated", revision: 2 });
    expect((await service.load(created.id)).revision).toBe(2);

    tab.abort();
    await bus.close();
  });

  it("lists every member of a pinned set as pinned without changing the saved pins", async () => {
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions: createMemorySessions(), bus });
    const { id } = await service.create({
      name: "Pinned annotations",
      snapshot: {
        ...defaultSnapshot(),
        pinnedTrackIds: ["ccres", "reserved"],
        trackSets: [
          { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: true },
        ],
      },
    });

    expect(await runStateCommand(service, id, "list_tracks", {})).toMatchObject({
      ok: true,
      value: {
        tracks: [
          { id: "ruler", pinned: false },
          { id: "genes", pinned: true },
          { id: "ccres", pinned: true },
        ],
      },
    });
    expect((await service.load(id)).snapshot.pinnedTrackIds).toEqual(["ccres", "reserved"]);
    await bus.close();
  });

  it("sorts track sets as a unit when an agent sorts without an open tab", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const initial = defaultSnapshot();
    const [ruler, genes, ccres] = initial.tracks;
    const trackSets = [
      { id: "annotations", title: "Annotations", trackIds: ["ruler", "ccres"], visible: true },
    ];
    const { id } = await service.create({
      name: "Grouped session",
      snapshot: { ...initial, tracks: [ruler, ccres, genes], trackSets, pinnedTrackIds: [] },
    });

    expect(
      await runStateCommand(service, id, "sort_tracks", {
        by: [{ field: "title", direction: "descending" }],
      }),
    ).toMatchObject({
      ok: true,
      value: { tracks: [{ id: "genes" }, { id: "ruler" }, { id: "ccres" }] },
    });
    const { snapshot: saved } = await service.load(id);
    expect(saved.tracks.map(({ base }) => base.id)).toEqual(["genes", "ruler", "ccres"]);
    expect(saved.trackSets).toEqual(trackSets);
    await bus.close();
  });

  it("removes tracks without an open tab as the browser does, dissolving a set left with one track", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const initial: SessionSnapshot = {
      ...defaultSnapshot(),
      trackSets: [
        { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: true },
      ],
      hiddenTrackIds: ["ccres"],
      pinnedTrackIds: ["genes"],
    };
    const { id } = await service.create({ name: "Grouped session", snapshot: initial });

    expect(
      await runStateCommand(service, id, "remove_tracks", { trackIds: ["ccres", "nope"] }),
    ).toMatchObject({ ok: false, code: "TRACK_NOT_FOUND" });
    expect((await service.load(id)).snapshot).toEqual(initial);

    expect(await runStateCommand(service, id, "remove_tracks", { trackIds: ["genes"] })).toEqual({
      ok: true,
      value: { removed: [{ id: "genes", title: expect.any(String), type: "gene" }] },
    });
    // The browser's own removal of the same track, for comparison.
    const stores = createStores("hg38")!;
    restore(stores, initial);
    expect(stores.useTrackStore.getState().applyTrackChanges({ remove: ["genes"] })).toEqual({
      ok: true,
    });
    const { snapshot: saved } = await service.load(id);
    expect(saved).toEqual(snapshot(stores));
    expect(saved.tracks.map(({ base }) => base.id)).toEqual(["ccres", "ruler"]);
    expect(saved.trackSets).toBeUndefined();
    expect(saved.hiddenTrackIds).toBeUndefined();
    await bus.close();
  });

  it.each([
    ["hg38", "chr1:0-10", "INVALID_PARAMS"],
    ["hg38", "chr1:10-5", "INVALID_PARAMS"],
    ["hg38", "chr1:1,00-200", "INVALID_PARAMS"],
    ["hg38", "chr1:100-", "INVALID_PARAMS"],
    ["hg38", "chr1:1-9007199254740992", "INVALID_PARAMS"],
    ["hg38", "chr1 100 200", "INVALID_PARAMS"],
    ["hg38", "chr1\t0\t10", "INVALID_PARAMS"],
    ["hg38", "chr99:1-10", "UNKNOWN_CHROMOSOME"],
    ["hg38", "chrM:16,570", "OUTSIDE_CHROMOSOME"],
    ["mm10", "chrM:16,300", "OUTSIDE_CHROMOSOME"],
    ["mm10", "chr22:1-2", "UNKNOWN_CHROMOSOME"],
    ["mm39", "chr1:1-10", "UNSUPPORTED_ASSEMBLY"],
    ["hg38", { chromosome: "chr1", start: 10, end: 5 }, "INVALID_PARAMS"],
    ["hg38", { chromosome: "chr99", start: 0, end: 10 }, "UNKNOWN_CHROMOSOME"],
    ["hg38", { chromosome: "", start: 0, end: 10 }, "UNKNOWN_CHROMOSOME"],
    ["hg38", { chromosome: "chrM", start: 16_569, end: 20_000 }, "OUTSIDE_CHROMOSOME"],
    ["mm39", { chromosome: "chr1", start: 0, end: 10 }, "UNSUPPORTED_ASSEMBLY"],
  ] as const)(
    "rejects set_region on %s for %j with %s and leaves the session unchanged",
    async (assembly, region, code) => {
      const bus = createMemorySessionBus();
      const service = createSessionService({ sessions: createMemorySessions(), bus });
      const initial = defaultSnapshot();
      initial.browser.assembly = assembly;
      const { id } = await service.create({ name: "Rejected region", snapshot: initial });

      expect(await runStateCommand(service, id, "set_region", { region })).toMatchObject({
        ok: false,
        code,
      });
      expect((await service.load(id)).revision).toBe(1);
      await bus.close();
    },
  );

  it.each([
    ["chr1:1,001-2,000", { chromosome: "chr1", start: 1000, end: 2000 }, false],
    ["chr1:1", { chromosome: "chr1", start: 0, end: 1 }, false],
    ["chrM:16,569-20,000", { chromosome: "chrM", start: 16_568, end: 16_569 }, true],
    [
      { chromosome: "chr7", start: 100, end: 500 },
      { chromosome: "chr7", start: 100, end: 500 },
      false,
    ],
    [
      { chromosome: "chrM", start: 16_568, end: 20_000 },
      { chromosome: "chrM", start: 16_568, end: 16_569 },
      true,
    ],
  ] as const)(
    "saves and returns %j as %j with clamped=%s without an open tab",
    async (region, expected, clamped) => {
      const bus = createMemorySessionBus();
      const service = createSessionService({ sessions: createMemorySessions(), bus });
      const { id } = await service.create({ name: "Navigation", snapshot: defaultSnapshot() });

      expect(await runStateCommand(service, id, "set_region", { region })).toEqual({
        ok: true,
        value: { region: expected, clamped },
      });
      expect((await service.load(id)).snapshot.browser.region).toEqual(expected);
      await bus.close();
    },
  );

  it("lists, sorts, and edits track metadata without an open tab", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const initial = defaultSnapshot();
    const created = await service.create({ name: "Headless MCP", snapshot: initial });
    const url = (id: string) => initial.tracks.find(({ base }) => base.id === id)!.config.url;

    // Listing initial tracks, with the files they show.
    expect(await runStateCommand(service, created.id, "list_tracks", {})).toEqual({
      ok: true,
      value: {
        tracks: [
          {
            id: "ruler",
            title: "Coordinates",
            type: "ruler",
            pinned: true,
            urls: {},
            metadata: {},
          },
          {
            id: "genes",
            title: "GENCODE 50 basic",
            type: "gene",
            pinned: false,
            urls: { url: url("genes") },
            metadata: {},
          },
          {
            id: "ccres",
            title: "Human cCREs",
            type: "ccre-bigbed",
            pinned: false,
            urls: { url: url("ccres") },
            metadata: {},
          },
        ],
      },
    });
    expect(url("genes")).toMatch(/^https:\/\//);

    // Sorting validation and pinned-ruler preservation.
    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "subject" }],
      }),
    ).toEqual({
      ok: false,
      code: "UNKNOWN_SORT_FIELD",
      error: 'Unknown sort field "subject". Available fields: "title", "type"',
    });
    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "type" }, { field: "type", direction: "descending" }],
      }),
    ).toMatchObject({ ok: false, code: "INVALID_PARAMS" });

    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "title", direction: "descending" }],
      }),
    ).toEqual({
      ok: true,
      value: {
        tracks: [
          { id: "ruler", title: "Coordinates" },
          { id: "ccres", title: "Human cCREs" },
          { id: "genes", title: "GENCODE 50 basic" },
        ],
      },
    });
    expect((await service.load(created.id)).snapshot.tracks.map(({ base }) => base.title)).toEqual([
      "Coordinates",
      "Human cCREs",
      "GENCODE 50 basic",
    ]);

    // Tagging and sorting by numeric metadata field.
    expect(
      await runStateCommand(service, created.id, "set_track_metadata", {
        trackIds: ["ccres", "genes"],
        set: { Interesting: true, Status: "abnormal" },
      }),
    ).toEqual({
      ok: true,
      value: {
        tracks: [
          { id: "ccres", metadata: { Interesting: true, Status: "abnormal" } },
          { id: "genes", metadata: { Interesting: true, Status: "abnormal" } },
        ],
      },
    });
    // Fields a change doesn't name stay.
    expect(
      await runStateCommand(service, created.id, "set_track_metadata", {
        trackIds: ["ccres"],
        set: { Status: "normal", Replicate: 2 },
        remove: ["Never set"],
      }),
    ).toEqual({
      ok: true,
      value: {
        tracks: [{ id: "ccres", metadata: { Interesting: true, Status: "normal", Replicate: 2 } }],
      },
    });
    // A name objects inherit, such as toString, is an ordinary field name.
    expect(
      await runStateCommand(service, created.id, "set_track_metadata", {
        trackIds: ["ccres"],
        remove: ["Interesting", "toString"],
      }),
    ).toEqual({
      ok: true,
      value: { tracks: [{ id: "ccres", metadata: { Status: "normal", Replicate: 2 } }] },
    });
    await runStateCommand(service, created.id, "set_track_metadata", {
      trackIds: ["genes"],
      set: { Replicate: 10 },
    });

    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "meta:Donor" }],
      }),
    ).toEqual({
      ok: false,
      code: "UNKNOWN_SORT_FIELD",
      error:
        'Unknown sort field "meta:Donor". Available fields: "title", "type", "meta:Interesting", "meta:Replicate", "meta:Status"',
    });
    expect(
      await runStateCommand(service, created.id, "sort_tracks", {
        by: [{ field: "meta:Replicate", direction: "descending" }],
      }),
    ).toEqual({
      ok: true,
      value: {
        tracks: [
          { id: "ruler", title: "Coordinates" },
          { id: "genes", title: "GENCODE 50 basic" },
          { id: "ccres", title: "Human cCREs" },
        ],
      },
    });
    expect(
      (await service.load(created.id)).snapshot.tracks.map(({ base, metadata }) => [
        base.id,
        metadata,
      ]),
    ).toEqual([
      ["ruler", undefined],
      ["genes", { Interesting: true, Status: "abnormal", Replicate: 10 }],
      ["ccres", { Status: "normal", Replicate: 2 }],
    ]);
    await bus.close();
  });

  it("rejects a URL batch with a reserved metadata field before adding any tracks", async () => {
    const unexpected = () => {
      throw new Error("Invalid input should stop before the command runs or saves");
    };
    const result = await runBrowserCommands(
      browserCommands,
      {
        stores: createStores("hg38")!,
        exportImage: unexpected,
        showImage: unexpected,
        addTracksFromUrls: unexpected,
      },
      {
        name: "add_tracks_from_urls",
        params: {
          tracks: [
            { url: "https://data.example.test/first.bw" },
            { url: "https://data.example.test/second.bw", metadata: { ["__proto__"]: "x" } },
          ],
        },
      },
      { signal: new AbortController().signal, save: unexpected },
    );
    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_PARAMS",
      error: expect.stringContaining("__proto__"),
    });
  });

  it("changes no track's metadata when a server state command names a missing track or invalid change", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const created = await service.create({ name: "Atomic metadata", snapshot: defaultSnapshot() });

    const cases = [
      [
        { trackIds: ["genes", "missing"], set: { Interesting: true } },
        { code: "TRACK_NOT_FOUND", error: 'No loaded track has the ID "missing"' },
      ],
      [{ trackIds: ["genes"] }, { code: "INVALID_PARAMS", error: "Give fields to set or remove" }],
      [
        { trackIds: ["genes"], set: { Status: "abnormal" }, remove: ["Status"] },
        { code: "INVALID_PARAMS", error: 'Fields both set and removed: "Status"' },
      ],
      [{ trackIds: ["genes", "genes"], set: { Interesting: true } }, { code: "INVALID_PARAMS" }],
      [{ trackIds: ["genes"], set: { Cells: ["K562"] } }, { code: "INVALID_PARAMS" }],
      [
        { trackIds: ["genes"], set: { ["__proto__"]: "x", Assay: "ChIP-seq" } },
        { code: "INVALID_PARAMS", error: expect.stringContaining("__proto__") },
      ],
      [
        { trackIds: ["genes"], set: { ["__proto__"]: "x" } },
        { code: "INVALID_PARAMS", error: expect.stringContaining("__proto__") },
      ],
      [{ trackIds: ["genes"], set: { id: "mine" } }, { code: "INVALID_PARAMS" }],
      [{ trackIds: ["genes"], set: { title: "Mine" } }, { code: "INVALID_PARAMS" }],
      [{ trackIds: ["genes"], set: { type: "gene" } }, { code: "INVALID_PARAMS" }],
      [
        // Each value is within its own limit; together they pass the track's.
        {
          trackIds: ["genes", "ccres"],
          set: Object.fromEntries(
            Array.from({ length: 10 }, (_, index) => [`Note ${index}`, "x".repeat(1000)]),
          ),
        },
        { code: "METADATA_TOO_LARGE" },
      ],
    ] as const;

    for (const [params, failure] of cases) {
      expect(
        await runStateCommand(service, created.id, "set_track_metadata", params),
      ).toMatchObject({ ok: false, ...failure });
    }
    const listed = await runStateCommand(service, created.id, "list_tracks", {});
    expect(listed).toEqual({
      ok: true,
      value: {
        tracks: [
          expect.objectContaining({ id: "ruler", metadata: {} }),
          expect.objectContaining({ id: "genes", metadata: {} }),
          expect.objectContaining({ id: "ccres", metadata: {} }),
        ],
      },
    });
  });

  it("stops a server state command that the caller cancels before it writes", async () => {
    const sessions = createMemorySessions();
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const created = await service.create({ name: "Cancelled", snapshot: defaultSnapshot() });
    const before = await service.load(created.id);
    const cancel = new AbortController();
    const load = sessions.load.bind(sessions);
    // The caller goes away while the command reads the session.
    sessions.load = async (id) => {
      const saved = await load(id);
      cancel.abort();
      return saved;
    };

    expect(
      await runStateCommand(
        service,
        created.id,
        "set_region",
        { region: { chromosome: "chr7", start: 100, end: 500 } },
        cancel.signal,
      ),
    ).toEqual({ ok: false, code: "CANCELLED", error: "The command was cancelled" });
    expect(await load(created.id)).toEqual(before);
    expect(
      await runStateCommand(service, created.id, "list_tracks", {}, cancel.signal),
    ).toMatchObject({ ok: false, code: "CANCELLED" });
  });

  it("diffs region pans, ignores derived track heights and jsonb key order, and preserves unchanged track refs", () => {
    const stores = createStores("hg38")!;
    const beforeTracks = [...stores.useTrackStore.getState().tracks];
    const base = { name: "Test", snapshot: defaultSnapshot() };

    // Derived track height changes alone produce no sync patch and identical syncKey.
    stores.useTrackStore.getState().updateTrack("genes", { base: { height: 96 } });
    const localGeneTrack = stores.useTrackStore.getState().getTrack("genes")!;
    const heightOnlyDoc = { name: "Test", snapshot: snapshot(stores) };
    expect(diffSessionPatch(base, heightOnlyDoc)).toBeUndefined();
    expect(syncKey(heightOnlyDoc)).toBe(syncKey(base));

    // Region pans produce a browser.region sync patch and update syncKey.
    stores.useBrowserStore.getState().setRegion({ chromosome: "chr1", start: 9_000, end: 12_000 });
    const pannedDoc = { name: "Test", snapshot: snapshot(stores) };
    expect(diffSessionPatch(base, pannedDoc)).toEqual({
      browser: { region: { chromosome: "chr1", start: 9_000, end: 12_000 } },
    });
    expect(syncKey(pannedDoc)).not.toBe(syncKey(base));

    // Applying a remote snapshot updates browser settings and region while keeping
    // local derived track height and unchanged track object references.
    const remote: SessionSnapshot = {
      ...defaultSnapshot(),
      browser: {
        ...defaultSnapshot().browser,
        fontSize: 18,
        region: { chromosome: "chr5", start: 2000, end: 4000 },
      },
    };
    applyRemoteSnapshot(stores, remote);
    expect(stores.useBrowserStore.getState().fontSize).toBe(18);
    expect(stores.useBrowserStore.getState().region).toEqual({
      chromosome: "chr5",
      start: 2000,
      end: 4000,
    });
    expect(stores.useTrackStore.getState().getTrack("ruler")).toBe(beforeTracks[0]);
    expect(stores.useTrackStore.getState().getTrack("genes")).toBe(localGeneTrack);
    expect(stores.useTrackStore.getState().getTrack("genes")!.base.height).toBe(96);
    expect(stores.useTrackStore.getState().getTrack("ccres")).toBe(beforeTracks[2]);

    // Reordered keys in config and metadata (as PostgreSQL jsonb returns) produce
    // identical syncKey/diff and preserve existing track object references.
    stores.useTrackStore
      .getState()
      .updateTrack("ccres", { metadata: { Assay: "ChIP", CellType: "K562" } });
    const taggedBefore = stores.useTrackStore.getState().getTrack("ccres")!;
    const taggedDoc = { name: "Test", snapshot: snapshot(stores) };
    const reorderedSnapshot: SessionSnapshot = {
      ...taggedDoc.snapshot,
      tracks: taggedDoc.snapshot.tracks.map((track) =>
        track.base.id === "ccres"
          ? {
              ...track,
              config: Object.fromEntries(Object.entries(track.config).reverse()),
              metadata: { CellType: "K562", Assay: "ChIP" },
            }
          : track,
      ),
    };
    const reorderedDoc = { name: "Test", snapshot: reorderedSnapshot };
    expect(syncKey(reorderedDoc)).toBe(syncKey(taggedDoc));
    expect(diffSessionPatch(taggedDoc, reorderedDoc)).toBeUndefined();
    applyRemoteSnapshot(stores, reorderedSnapshot);
    expect(stores.useTrackStore.getState().getTrack("ccres")).toBe(taggedBefore);
  });

  it("leaves every store unchanged when a remote snapshot's track fails validation", () => {
    const stores = createStores("hg38")!;
    const before = snapshot(stores);
    const highlight = {
      id: "h1",
      region: { chromosome: "chr1", start: 100, end: 200 },
      color: "#ff0000",
    };
    const remote: SessionSnapshot = {
      ...before,
      browser: { ...before.browser, fontSize: 18, highlights: [highlight] },
      regionGroups: [{ id: "g1", name: "Group", color: null, collapsed: false, regionIds: ["h1"] }],
      tracks: [...before.tracks, { ...before.tracks[1], type: "not-a-track-type" }],
    };
    expect(() => applyRemoteSnapshot(stores, remote)).toThrow(
      "No track module registered for type: not-a-track-type",
    );
    expect(snapshot(stores)).toEqual(before);
  });

  it("returns a closed SSE stream cleanly when the request aborts before or during authorization", async () => {
    const baseSessions = createMemorySessions();
    let releaseAuth!: () => void;
    const sessions: Sessions = {
      ...baseSessions,
      async authorize(id) {
        await baseSessions.authorize(id);
        await new Promise<void>((resolve) => {
          releaseAuth = resolve;
        });
      },
    };
    const bus = createMemorySessionBus();
    const service = createSessionService({ sessions, bus });
    const created = await baseSessions.create({
      name: "Aborted stream",
      snapshot: defaultSnapshot(),
    });

    const abort = new AbortController();
    const opening = openSessionEventStream(
      new Request(`http://localhost/api/sessions/${created.id}/events?sinceRevision=1`, {
        signal: abort.signal,
      }),
      created.id,
      async () => service,
    );
    await Promise.resolve();
    await Promise.resolve();
    // Client disconnects while authorize() is still pending.
    abort.abort();
    releaseAuth();

    const response = await opening;
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    expect(await reader.read()).toEqual({ done: true, value: undefined });
    reader.releaseLock();
    await bus.close();
  });
});

it("keeps a committed save successful when the single retry stalls reconnecting", async () => {
  const connect = vi
    .fn<SharedRedisConnection["connect"]>()
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockImplementation(() => new Promise(() => {}));
  const bus = createRedisSessionBus({
    namespace: testNamespace(),
    connection: { connect, onDisconnect: () => () => {} },
    timeoutMs: 20,
  });
  const service = createSessionService({ sessions: createMemorySessions(), bus });
  const { id } = await service.create({ name: "Retry", snapshot: defaultSnapshot() });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await service.patch(id, {
      clientId: crypto.randomUUID(),
      saveId: crypto.randomUUID(),
      patch: { name: "Saved" },
    });
    expect(await service.load(id)).toMatchObject({ name: "Saved", revision: 2 });
    expect(connect).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("Session bus publish failed", expect.anything());
  } finally {
    log.mockRestore();
    await bus.close();
  }
});

describe.skipIf(!testRedisUrl)("RedisSessionBus cross-instance pub/sub", () => {
  // Both instances serve the same database. Deployment tests cover how they choose the namespace.
  const namespace = testNamespace();
  let connA: RedisConnection;
  let connB: RedisConnection;
  let busA: SessionBus;
  let busB: SessionBus;

  beforeAll(() => {
    connA = createRedisConnection({ url: testRedisUrl! });
    connB = createRedisConnection({ url: testRedisUrl! });
    busA = createRedisSessionBus({ connection: connA, namespace });
    busB = createRedisSessionBus({ connection: connB, namespace });
  });

  afterAll(async () => {
    await Promise.all([busA.close(), busB.close()]);
    await Promise.all([connA.close(), connB.close()]);
  });

  it("delivers a saved revision while the cached publisher reconnects", async () => {
    const proxy = await countingProxy(testRedisUrl!);
    const connection = createRedisConnection({ url: proxy.url });
    const bus = createRedisSessionBus({ namespace, connection });
    const sessions = createMemorySessions();
    const writer = createSessionService({ sessions, bus });
    const reader = createSessionService({ sessions, bus: busB });
    const { id } = await writer.create({ name: "Retry", snapshot: defaultSnapshot() });
    const tab = new AbortController();
    const events = createEventCollector();
    try {
      await reader.subscribe(id, events.push, tab.signal, { sinceRevision: 1 });
      await connection.connect();
      // Drop the writer's sockets just before the save. node-redis reconnects
      // the same cached publisher while the reader stays subscribed.
      proxy.cut();
      const clientId = crypto.randomUUID();
      await writer.patch(id, { clientId, saveId: crypto.randomUUID(), patch: { name: "Saved" } });
      // A missed hint leaves this marker first in the reader queue.
      await busA.publish(id, { type: "collections-changed" });
      expect(await events.next()).toEqual({
        type: "updated",
        revision: 2,
        sourceClientId: clientId,
      });
    } finally {
      tab.abort();
      await bus.close();
      await connection.close();
      await proxy.close();
    }
  });

  it("delivers lightweight pub/sub revision hints between two separate server instances", async () => {
    const sessions = createMemorySessions();
    const serviceA = createSessionService({ sessions, bus: busA });
    const serviceB = createSessionService({ sessions, bus: busB });

    const created = await serviceA.create({ name: "Cross-instance", snapshot: defaultSnapshot() });

    const controller = new AbortController();
    const eventsOnB = createEventCollector();
    await serviceB.subscribe(created.id, eventsOnB.push, controller.signal, { sinceRevision: 1 });
    const received = eventsOnB.next();

    // Instance A mutates; Instance B's subscriber receives the revision hint via Redis pub/sub.
    const sourceClientId = crypto.randomUUID();
    await serviceA.patch(created.id, {
      clientId: sourceClientId,
      saveId: crypto.randomUUID(),
      patch: { browser: { fontSize: 16 } },
    });

    expect(await received).toEqual({ type: "updated", revision: 2, sourceClientId });

    await serviceA.remove(created.id);
    expect(await eventsOnB.next()).toEqual({ type: "deleted", sessionId: created.id });

    controller.abort();
  });
});
