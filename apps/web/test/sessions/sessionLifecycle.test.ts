// @vitest-environment jsdom

import type { SessionSnapshot } from "../../features/sessions/snapshot.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../../features/browser/assemblies";
import { snapshot } from "../../features/sessions/storeSnapshot";
import { maxSessionBytes } from "../../features/browser/limits";
import { createSession } from "../../features/sessions/session";
import { createSessionTransport } from "../../features/sessions/transport";
import { controlSessionRequests, type SessionRequests } from "../sessionRequests";

// The session owner, its Effect autosave, the HTTP transport, and the stores are real.
// Only `fetch` is replaced, by the in-memory session routes, and timers are fake.
let server: SessionRequests;
let session: ReturnType<typeof createSession>;
let stop: () => void;
let shown: (string | undefined)[];

async function startStores(assembly: string) {
  const stores = createStores(assembly);
  return stores && { stores };
}

function start() {
  shown = [];
  session = createSession({
    transport: createSessionTransport(),
    createStores,
    startStores,
    navigation: { show: (id) => shown.push(id) },
  });
  stop = session.start();
}
const state = () => session.store.getState();
const stores = () => state().active!.stores;
const setFontSize = (fontSize: number) => stores().useBrowserStore.setState({ fontSize });
const writes = () => server.writes().map(({ method }) => method);
const puts = () => server.requests.filter(({ method }) => method === "PATCH");
const saveIds = () => puts().map(({ body }) => body!.saveId);
const savedFontSize = (id: string) => server.stored.get(id)?.snapshot.browser.fontSize;
/** Let fibers, requests, and timers run for `ms` of fake time. */
async function advance(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 50) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    await vi.advanceTimersByTimeAsync(Math.min(50, ms - elapsed));
  }
}
/** List the saved sessions again, as focusing the window does, until there are `count`. */
async function listAll(count: number) {
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(state().sessions).toHaveLength(count));
}
/** Hide the page, as switching tabs or apps does. */
function hide() {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
}
/** Whether closing the tab now asks for confirmation. */
function closeTab() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
function defaults() {
  return snapshot(createStores("hg38")!);
}
/** A saved hg38 session that differs from the defaults in every saved setting. */
function savedSnapshot(): SessionSnapshot {
  const { browser, tracks } = defaults();
  return {
    version: 1,
    browser: {
      ...browser,
      region: { chromosome: "chr2", start: 1000, end: 2000 },
      basePairDetail: { maxVisibleBases: 250 },
      fontSize: 15,
      highlights: [
        {
          id: "promoter",
          region: { chromosome: "chr2", start: 1100, end: 1200 },
          color: "#123456",
        },
        { id: "enhancer", region: { start: 1500, end: 1600 }, color: "#abcdef", opacity: 0.4 },
      ],
      selectionMode: "highlight",
    },
    tracks: [...tracks].reverse().map((track) => ({
      ...track,
      base: { ...track.base, title: `Saved ${track.base.title}` },
      ...(track.base.id === "ccres" ? { metadata: { Source: "SCREEN", Interesting: true } } : {}),
    })),
    // Pinned tracks lead the display order.
    pinnedTrackIds: ["ccres"],
    regionGroups: [
      {
        id: "elements",
        name: "Elements",
        color: "#1a73e8",
        collapsed: true,
        regionIds: ["promoter", "enhancer"],
      },
    ],
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  server = controlSessionRequests();
  start();
});

afterEach(() => {
  stop();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("restores every saved setting before saving, then saves whole snapshots of later edits", async () => {
  const id = server.add("Promoter scan", savedSnapshot());
  await state().open(id);

  expect(state().active).toMatchObject({ id, name: "Promoter scan" });
  expect(snapshot(stores())).toEqual(savedSnapshot());
  expect(shown).toEqual([id]);
  await advance(1000);
  expect(writes()).toEqual([]);
  expect(state().saveStatus).toBe("saved");

  stores().useBrowserStore.getState().setRegion({ chromosome: "chr1", start: 5000, end: 6000 });
  setFontSize(18);
  stores().useBrowserStore.getState().removeHighlight("enhancer");
  stores().useTrackStore.getState().setPinnedTrackIds([]);
  stores().useTrackStore.getState().reorderTracks(["ruler", "genes", "ccres"]);
  stores().useRegionGroupStore.getState().setCollapsed("elements", false);
  stores()
    .useTrackStore.getState()
    .updateTrack("ccres", { metadata: { Source: "SCREEN", Interesting: false } });
  state().rename("Enhancer scan");
  expect(state().saveStatus).toBe("saving");
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));

  // One write carries all synced edits, including browser.region.
  expect(puts()).toHaveLength(1);
  expect(server.stored.get(id)!.name).toBe("Enhancer scan");
  expect(server.stored.get(id)!.snapshot).toMatchObject({
    browser: {
      region: { chromosome: "chr1", start: 5000, end: 6000 },
      fontSize: 18,
      highlights: [{ id: "promoter" }],
    },
    tracks: [
      { base: { id: "ruler" } },
      { base: { id: "genes" } },
      { base: { id: "ccres" }, metadata: { Source: "SCREEN", Interesting: false } },
    ],
    pinnedTrackIds: [],
    // The removed highlight left its group.
    regionGroups: [{ id: "elements", collapsed: false, regionIds: ["promoter"] }],
  });
  expect(state().sessions.map(({ name }) => name)).toEqual(["Enhancer scan"]);
});

it("writes one snapshot at a time, and an older acknowledgement leaves newer edits unsaved", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const first = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  setFontSize(16);
  await advance(1000);
  expect(puts()).toHaveLength(1);

  const second = server.hold("PATCH");
  first.release();
  await vi.waitFor(() => expect(puts()).toHaveLength(2));
  expect(savedFontSize(id)).toBe(14);
  expect(state().saveStatus).toBe("saving");
  second.release();
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(puts()).toHaveLength(2);
  expect(savedFontSize(id)).toBe(16);
});

it("waits for a quiet 200ms after a sustained burst before saving the newest edits", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  for (const size of [14, 15, 16, 17]) {
    setFontSize(size);
    await advance(100);
    expect(puts()).toHaveLength(0);
  }
  await advance(100);
  expect(puts()).toHaveLength(1);
  expect(savedFontSize(id)).toBe(17);
  expect(state().saveStatus).toBe("saved");
});

it("keeps a revert unsaved after a write whose response was lost, until that write settles", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const original = stores().useBrowserStore.getState().fontSize;
  server.lose("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  expect(savedFontSize(id)).toBe(14);

  setFontSize(original);
  expect(state().saveStatus).toBe("retrying");
  expect(closeTab()).toBe(true);
  await advance(1000);
  expect(state().saveStatus).toBe("saved");

  expect(puts().map(({ body }) => body!.patch!.browser!.fontSize)).toEqual([14, 14, original]);
  expect(saveIds()[1]).toBe(saveIds()[0]);
  expect(saveIds()[2]).not.toBe(saveIds()[0]);
  expect(server.stored.get(id)).toMatchObject({ revision: 3 });
  expect(savedFontSize(id)).toBe(original);
  expect(closeTab()).toBe(false);

  server.fail("PATCH");
  setFontSize(16);
  expect(state().saveStatus).toBe("saving");
  await advance(250);
  expect(puts()).toHaveLength(4);
  expect(state().saveStatus).toBe("retrying");
  await advance(1000);
  expect(puts()).toHaveLength(5);
  expect(savedFontSize(id)).toBe(16);
  expect(state().saveStatus).toBe("saved");
  await advance(2000);
  expect(puts()).toHaveLength(5);
});
it("keeps retry backoff independent of edits during the wait", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  server.fail("PATCH");
  setFontSize(14);
  await advance(250);
  expect(state().saveStatus).toBe("retrying");
  for (const size of [15, 16, 17, 18, 19]) {
    setFontSize(size);
    await advance(150);
    expect(puts()).toHaveLength(1);
  }
  setFontSize(20);
  await advance(200);
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(puts().map(({ body }) => body!.patch!.browser!.fontSize)).toEqual([14, 14, 20]);
  expect(savedFontSize(id)).toBe(20);
});
it("keeps a revert unsaved until an outstanding write and its correction finish", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const original = stores().useBrowserStore.getState().fontSize;
  const first = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  setFontSize(original);
  expect(state().saveStatus).toBe("saving");
  expect(closeTab()).toBe(true);
  await advance(250);
  const correction = server.hold("PATCH");
  first.release();
  await vi.waitFor(() => expect(puts()).toHaveLength(2));
  expect(savedFontSize(id)).toBe(14);
  expect(state().saveStatus).toBe("saving");
  correction.release();
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(savedFontSize(id)).toBe(original);
  expect(closeTab()).toBe(false);
});

it("resends a failed write after a revert, because it may have been applied", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const original = stores().useBrowserStore.getState().fontSize;
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  setFontSize(original);
  expect(state().saveStatus).toBe("saving");
  write.fail();
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  expect(closeTab()).toBe(true);
  await advance(1000);
  expect(state().saveStatus).toBe("saved");
  expect(puts()).toHaveLength(3);
  expect(saveIds()[1]).toBe(saveIds()[0]);
  expect(savedFontSize(id)).toBe(original);
  expect(closeTab()).toBe(false);
});
it("flushes immediately when closing during the debounce", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  setFontSize(14);
  await advance(50);
  expect(puts()).toHaveLength(0);
  const closing = state().close();
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
  await closing;
  expect(savedFontSize(id)).toBe(14);
  expect(puts()).toHaveLength(1);
});

it("continues saving after clearing an optional track setting", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const sequenceUrl = "https://example.test/reference.2bit";
  stores().useTrackStore.getState().updateTrack("ruler", { config: { sequenceUrl } });
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(server.stored.get(id)!.snapshot.tracks[0].config).toMatchObject({ sequenceUrl });

  stores()
    .useTrackStore.getState()
    .updateTrack("ruler", { config: { sequenceUrl: undefined } });
  setFontSize(16);
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(savedFontSize(id)).toBe(16);
  expect(server.stored.get(id)!.snapshot.tracks[0].config).not.toHaveProperty("sequenceUrl");
});

it("retries failed writes with backoff, keeping edits made meanwhile pending until saved", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  server.fail("PATCH");
  server.lose("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  setFontSize(16);
  await vi.waitFor(() => expect(savedFontSize(id)).toBe(14));
  const retry = server.hold("PATCH");
  await vi.waitFor(() => expect(puts()).toHaveLength(3), { timeout: 5000 });
  expect(state().saveStatus).toBe("retrying");
  retry.release();
  await vi.waitFor(() => expect(puts()).toHaveLength(4));
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(new Set(saveIds().slice(0, 3)).size).toBe(1);
  expect(puts()[3].body!.patch!.browser!.fontSize).toBe(16);
  expect(server.stored.get(id)).toMatchObject({ revision: 3 });
  expect(savedFontSize(id)).toBe(16);
});
it.each([
  ["keeps failing to load", 503, "Could not open the session. Try again."],
  ["is missing", 404, "This session was not found. It may have been deleted."],
])("never saves defaults over a session that %s", async (_, status, error) => {
  const id = server.add("Session", savedSnapshot());
  await advance(100);
  if (status === 503) for (let attempt = 0; attempt < 3; attempt++) server.fail("GET");
  const opening = state().open(status === 404 ? crypto.randomUUID() : id);
  await advance(3000);
  await opening;

  expect(state()).toMatchObject({ active: undefined, error, pending: undefined });
  expect(shown).toEqual([]);
  expect(writes()).toEqual([]);
  expect(server.stored.get(id)!.snapshot).toEqual(savedSnapshot());
});

it("refuses to open a session for an unsupported assembly without saving it", async () => {
  const id = server.add("Mouse", {
    ...defaults(),
    browser: { ...defaults().browser, assembly: "mm39" },
  });
  await state().open(id);
  expect(state()).toMatchObject({
    active: undefined,
    error: "This session's saved state cannot be restored.",
  });
  await advance(1000);
  expect(writes()).toEqual([]);
});

it("saves edits, including ones made while the next session loads, before switching", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", savedSnapshot());
  await state().open(a);
  setFontSize(14);
  const load = server.hold("GET");
  const switching = state().open(b);
  await advance(100);
  setFontSize(20);
  load.release();
  await switching;

  expect(state().error).toBeUndefined();
  expect(state().active!.id).toBe(b);
  expect(savedFontSize(a)).toBe(20);
  expect(shown).toEqual([a, b]);
});

it("keeps the active session and its edits when they cannot be saved before switching", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await state().open(a);
  const write = server.hold("PATCH");
  setFontSize(14);
  const switching = state().open(b);
  // Switching writes immediately rather than after the edit delay.
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  write.fail();
  await switching;

  expect(state().active!.id).toBe(a);
  expect(state().error).toBe("Could not save “A”. Its changes are kept here.");
  expect(stores().useBrowserStore.getState().fontSize).toBe(14);
  expect(shown.at(-1)).toBe(a);

  // Saving continues in the background; selecting B again then succeeds.
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"), { timeout: 5000 });
  await state().open(b);
  expect(state().active!.id).toBe(b);
  expect(savedFontSize(a)).toBe(14);
});

it("keeps the active session when the next one cannot be opened", async () => {
  const a = server.add("A", defaults());
  await state().open(a);
  await state().open(crypto.randomUUID());
  expect(state().active!.id).toBe(a);
  expect(state().error).toBe("This session was not found. It may have been deleted.");
  expect(shown).toEqual([a, a]);
});

it("opens only the newest requested session", async () => {
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await advance(100);
  const slow = server.hold("GET");
  const openingB = state().open(b);
  await advance(100);
  await state().open(c);
  slow.release();
  await openingB;
  await advance(500);
  expect(state().active!.id).toBe(c);
  expect(shown).toEqual([c]);
});

it("closes the active session once its edits save, deletes it only when confirmed, and never writes it again", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const oldStores = stores();
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  setFontSize(16);
  const removing = state().remove(id);
  await advance(500);
  expect(writes()).toEqual(["PATCH"]);
  expect(state().active!.id).toBe(id);

  write.release();
  await removing;
  // The edit made during the write is saved too, so undoing would bring it back.
  expect(writes()).toEqual(["PATCH", "PATCH"]);
  expect(savedFontSize(id)).toBe(16);
  expect(state()).toMatchObject({
    active: undefined,
    saveStatus: undefined,
    sessions: [],
    deleted: [{ id, name: "Session" }],
  });
  expect(shown.at(-1)).toBeUndefined();
  expect(closeTab()).toBe(false);
  // Listing again, as focusing the window does, still leaves it out.
  window.dispatchEvent(new Event("focus"));
  await advance(100);
  expect(state().sessions).toEqual([]);

  await state().confirmDelete();
  expect(writes()).toEqual(["PATCH", "PATCH", "DELETE"]);
  expect(server.stored.has(id)).toBe(false);
  expect(state().deleted).toBeUndefined();

  oldStores.useBrowserStore.setState({ fontSize: 22 });
  await advance(3000);
  expect(writes()).toEqual(["PATCH", "PATCH", "DELETE"]);
});

it("brings back a deleted session, reopening it only in place of no session", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await listAll(2);
  await state().open(a);
  setFontSize(14);
  await state().remove(a);
  expect(state().sessions.map(({ id }) => id)).toEqual([b]);
  // History may lead back to it, but it cannot be opened until it is undone.
  await state().open(a);
  expect(state().active).toBeUndefined();
  expect(state().error).toBe("This session was deleted.");

  await state().undoDelete();
  expect(state().deleted).toBeUndefined();
  expect(state().sessions.map(({ id }) => id)).toEqual([a, b]);
  expect(state().active!.id).toBe(a);
  expect(stores().useBrowserStore.getState().fontSize).toBe(14);
  expect(state().error).toBeUndefined();
  expect(shown.at(-1)).toBe(a);

  // Once another session opens, undoing lists the deleted one but leaves the other open.
  await state().remove(a);
  await state().open(b);
  await state().open(a);
  expect(state().error).toBe("This session was deleted.");
  await state().undoDelete();
  expect(state().sessions.map(({ id }) => id)).toEqual([a, b]);
  expect(state().active!.id).toBe(b);
  expect(state().error).toBeUndefined();
  expect(writes()).toEqual(["PATCH"]);
  expect(server.stored.size).toBe(2);

  // Nor in place of one still being created.
  await state().remove(b);
  const creating = state().create({ name: "New", assembly: "hg38" });
  await state().undoDelete();
  await creating;
  expect(state().active!.name).toBe("New");
  expect(state().sessions.map(({ name }) => name)).toEqual(["A", "B", "New"]);
});

it("confirms a waiting deletion before the next one, and lists it again if the server keeps it", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().remove(a);
  expect(writes()).toEqual([]);
  await state().remove(b);
  await vi.waitFor(() => expect(writes()).toEqual(["DELETE"]));
  expect(server.stored.has(a)).toBe(false);
  expect(state().deleted).toEqual([{ id: b, name: "B" }]);
  expect(state().sessions.map(({ id }) => id)).toEqual([c]);

  server.fail("DELETE");
  await state().confirmDelete();
  expect(state().error).toBe("Could not delete “B”. Try again.");
  await vi.waitFor(() => expect(state().sessions.map(({ id }) => id)).toEqual([b, c]));
  expect(state().deleted).toBeUndefined();
});

it("deletes a waiting session once the page is hidden, sending the rest as it goes away", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  const d = server.add("D", defaults());
  await listAll(4);
  await state().removeAll();
  // A hidden page may be discarded without going away, so every one is sent at once.
  server.hold("DELETE");
  hide();
  await vi.waitFor(() => expect(writes()).toEqual(["DELETE", "DELETE", "DELETE", "DELETE"]));
  expect(server.writes().every(({ keepalive }) => keepalive)).toBe(true);
  expect(state().deleted).toBeUndefined();
  expect([...server.stored.keys()]).toEqual([a]);

  // Going away sends again only what was never sent, here none.
  window.dispatchEvent(new Event("pagehide"));
  await advance(100);
  expect(writes()).toHaveLength(4);
  for (const id of [b, c, d]) expect(server.stored.has(id)).toBe(false);
});

it("sends confirmed deletions not yet sent as the page goes away", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().removeAll();
  server.hold("DELETE");
  // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
  void state().confirmDelete();
  await vi.waitFor(() => expect(writes()).toEqual(["DELETE"]));
  window.dispatchEvent(new Event("pagehide"));
  await vi.waitFor(() => expect(writes()).toHaveLength(3));
  expect(server.writes().map(({ id, keepalive }) => [id, keepalive])).toEqual([
    [a, true],
    [b, true],
    [c, true],
  ]);
  expect([...server.stored.keys()]).toEqual([a]);
});

it("changes accounts only once deletions confirmed before have finished", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await listAll(2);
  await state().remove(a);
  const deletion = server.hold("DELETE");
  // oxlint-disable-next-line typescript/no-floating-promises -- Session operations observe Effect failures and always resolve.
  void state().confirmDelete();
  await vi.waitFor(() => expect(writes()).toEqual(["DELETE"]));
  const change = vi.fn<() => void>();
  const closing = state().close({ next: change });
  await advance(500);
  expect(change).not.toHaveBeenCalled();
  deletion.release();
  await closing;
  expect(change).toHaveBeenCalledOnce();
  expect(server.stored.has(a)).toBe(false);

  // One still waiting is confirmed first too.
  await state().remove(b);
  await state().close({ next: change });
  expect(writes()).toEqual(["DELETE", "DELETE"]);
  expect(server.stored.size).toBe(0);
  expect(change).toHaveBeenCalledTimes(2);
});

it("keeps a session unlisted and closed until the server answers its confirmed deletion", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await listAll(2);
  await state().remove(a);
  const deletion = server.hold("DELETE");
  const confirming = state().confirmDelete();
  await vi.waitFor(() => expect(writes()).toEqual(["DELETE"]));
  // The server still lists it, but it stays out of the list and cannot be opened.
  const lists = () => server.requests.filter(({ method, id }) => method === "GET" && !id).length;
  const listed = lists();
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(lists()).toBe(listed + 1));
  await advance(100);
  expect(state().sessions.map(({ id }) => id)).toEqual([b]);
  await state().open(a);
  expect(state().active).toBeUndefined();
  expect(state().error).toBe("This session was deleted.");

  deletion.release();
  await confirming;
  window.dispatchEvent(new Event("focus"));
  await advance(100);
  expect(state().sessions.map(({ id }) => id)).toEqual([b]);
});

it("keeps a waiting deletion saved when the account changes elsewhere", async () => {
  const a = server.add("A", defaults());
  await listAll(1);
  await state().remove(a);
  // The new account's credentials must not carry the old account's deletion.
  stop();
  server.user = "user_bob";
  start();
  await vi.waitFor(() => expect(state().status).toBe("ready"));
  await advance(7000);
  expect(writes()).toEqual([]);
  expect(server.stored.has(a)).toBe(true);
});

it("refuses to open a session that a deletion requested earlier takes away", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await listAll(2);
  await state().open(a);
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  const removing = state().removeAll();
  const opening = state().open(b);
  write.release();
  await removing;
  await opening;
  expect(state().active).toBeUndefined();
  expect(state().error).toBe("This session was deleted.");
  expect(server.requests.some(({ method, id }) => method === "GET" && id === b)).toBe(false);
});

it("deletes the active session at once when its edits cannot be saved, resuming saving if that fails", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const previous = state().active!;
  // The write and the one Delete sends at once both fail, so the edit cannot be saved.
  server.fail("PATCH");
  server.fail("PATCH");
  setFontSize(16);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  const deletion = server.hold("DELETE");
  const removing = state().remove(id);
  await vi.waitFor(() => expect(writes()).toContain("DELETE"));
  expect(previous.signal.aborted).toBe(true);
  expect(closeTab()).toBe(true);
  deletion.fail();
  await removing;
  expect(state().active!.id).toBe(id);
  expect(stores()).toBe(previous.stores);
  expect(stores().useBrowserStore.getState().fontSize).toBe(16);
  expect(state().active!.signal).not.toBe(previous.signal);
  expect(state().active!.signal.aborted).toBe(false);
  expect(state().error).toBe("Could not delete “Session”. Try again.");

  setFontSize(18);
  // After the retry backoff of the two failed writes.
  await advance(3000);
  expect(savedFontSize(id)).toBe(18);
  // Terminal save failure must also abort the renewed attachment.
  server.stored.delete(id);
  setFontSize(20);
  await vi.waitFor(() => expect(state().active!.signal.aborted).toBe(true));
});

it("takes every session away once the active one's edits save, until confirmed or undone", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().open(b);
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  const removing = state().removeAll();
  await advance(500);
  expect(state().active!.id).toBe(b);

  write.release();
  await removing;
  expect(writes()).toEqual(["PATCH"]);
  expect(state()).toMatchObject({ active: undefined, saveStatus: undefined, sessions: [] });
  expect(state().deleted!.map(({ id }) => id)).toEqual([a, b, c]);
  expect(shown.at(-1)).toBeUndefined();

  // Undoing brings back every one and reopens the one that was open.
  await state().undoDelete();
  expect(state().sessions.map(({ id }) => id)).toEqual([a, b, c]);
  expect(state().active!.id).toBe(b);
  expect(stores().useBrowserStore.getState().fontSize).toBe(14);

  await state().removeAll();
  await state().confirmDelete();
  expect(server.writes().map(({ method, id }) => [method, id])).toEqual([
    ["PATCH", b],
    ["DELETE", a],
    ["DELETE", b],
    ["DELETE", c],
  ]);
  expect(server.stored.size).toBe(0);
  expect(state().sessions).toEqual([]);
  expect(state().error).toBeUndefined();
});

it("stops confirming at the first deletion the server keeps, listing it and the rest again", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().removeAll();
  const first = server.hold("DELETE");
  server.fail("DELETE");
  const confirming = state().confirmDelete();
  first.release();
  await confirming;
  expect(writes()).toEqual(["DELETE", "DELETE"]);
  expect([...server.stored.keys()]).toEqual([b, c]);
  expect(state().error).toBe("Could not delete every session. Try again.");
  await vi.waitFor(() => expect(state().sessions.map(({ id }) => id)).toEqual([b, c]));
  expect(server.stored.has(a)).toBe(false);
});

it("deletes the active session at once when its edits cannot be saved, and the rest with undo", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().open(a);
  server.fail("PATCH");
  server.fail("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  await state().removeAll();
  expect(writes()).toEqual(["PATCH", "PATCH", "DELETE"]);
  expect(server.stored.has(a)).toBe(false);
  expect(state().active).toBeUndefined();
  expect(state().deleted!.map(({ id }) => id)).toEqual([b, c]);

  await state().undoDelete();
  expect(state().sessions.map(({ id }) => id)).toEqual([b, c]);
  expect(state().active).toBeUndefined();
});

it("takes every session but the active one away, which stays open and saving", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  const c = server.add("C", defaults());
  await listAll(3);
  await state().open(b);
  await state().removeAll({ keepActive: true });
  expect(writes()).toEqual([]);
  expect(state().sessions.map(({ id }) => id)).toEqual([b]);
  expect(state().deleted!.map(({ id }) => id)).toEqual([a, c]);
  expect(state().active!.id).toBe(b);
  expect(state().active!.signal.aborted).toBe(false);

  await state().undoDelete();
  expect(state().sessions.map(({ id }) => id)).toEqual([a, b, c]);
  expect(state().active!.id).toBe(b);

  await state().removeAll({ keepActive: true });
  await state().confirmDelete();
  expect(server.writes().map(({ method, id }) => [method, id])).toEqual([
    ["DELETE", a],
    ["DELETE", c],
  ]);
  expect([...server.stored.keys()]).toEqual([b]);
  expect(state().error).toBeUndefined();

  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
});

it("keeps a newly created session with unsaved edits when the page hides during Delete all but current", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await listAll(2);
  await state().create({ name: "New", assembly: "hg38" });
  const created = state().active!.id;
  // Its first save is still out when the offer starts.
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  await state().removeAll({ keepActive: true });
  expect(state().deleted!.map(({ id }) => id)).toEqual([a, b]);

  hide();
  await vi.waitFor(() => expect(server.stored.has(a) || server.stored.has(b)).toBe(false));
  write.release();
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(
    server
      .writes()
      .filter(({ method }) => method === "DELETE")
      .map(({ id }) => id),
  ).toEqual([a, b]);
  expect([...server.stored.keys()]).toEqual([created]);
  expect(savedFontSize(created)).toBe(14);
  expect(state().active!.id).toBe(created);
  expect(state().sessions.map(({ id }) => id)).toEqual([created]);
});

it("keeps edits to a session deleted elsewhere unsaved until they are discarded", async () => {
  const id = server.add("Session", defaults());
  const other = server.add("Other", defaults());
  await state().open(id);
  server.stored.delete(id);
  const { signal } = state().active!;
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("failed"));
  expect(state().error).toBe("This session was deleted elsewhere. Its changes cannot be saved.");
  expect(signal.aborted).toBe(true);
  setFontSize(16);
  await advance(5000);
  expect(writes()).toEqual(["PATCH"]);
  expect(server.stored.has(id)).toBe(false);
  expect(closeTab()).toBe(true);

  // Opening another session would lose the edits, so this one stays open.
  await state().open(other);
  expect(state().active!.id).toBe(id);
  expect(state().error).toBe("Could not save “Session”. Its changes are kept here.");
  expect(stores().useBrowserStore.getState().fontSize).toBe(16);

  expect(await state().close({ discard: true })).toBe("closed");
  expect(state()).toMatchObject({ active: undefined, saveStatus: undefined });
  expect(closeTab()).toBe(false);
  await state().open(other);
  expect(state().active!.id).toBe(other);
  expect(writes()).toEqual(["PATCH"]);
});

it("aborts the active session's signal as it is replaced, removed, closed, or stopped", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  // Record whether each session's signal had aborted when it stopped being active.
  const abortedWhenReplaced: boolean[] = [];
  session.store.subscribe((next, previous) => {
    if (previous.active && next.active?.signal !== previous.active.signal)
      abortedWhenReplaced.push(previous.active.signal.aborted);
  });

  await state().open(a);
  const first = state().active!.signal;
  state().rename("Renamed");
  expect(state().active!.signal).toBe(first);
  await state().open(b);
  await state().remove(b);
  await state().open(a);
  await state().close();
  await state().open(a);
  stop();
  expect(abortedWhenReplaced).toEqual([true, true, true, true]);
  start();
});

it("refuses to resend edits too large to save, and saves once they are changed", async () => {
  const id = server.add("Session", defaults());
  const other = server.add("Other", defaults());
  await state().open(id);
  const title = (title: string) =>
    stores().useTrackStore.getState().updateTrack("ruler", { base: { title } });
  const savedTitle = () =>
    server.stored.get(id)!.snapshot.tracks.find(({ base }) => base.id === "ruler")!.base.title;
  title("x".repeat(maxSessionBytes));
  await vi.waitFor(() => expect(state().saveStatus).toBe("failed"));
  expect(state().error).toBe(
    "The latest changes are too large or invalid to save. Change them to keep saving.",
  );
  // A further edit can still save, so work on the stores may continue.
  expect(state().active!.signal.aborted).toBe(false);
  await advance(5000);
  expect(puts()).toHaveLength(1);
  expect(closeTab()).toBe(true);

  // Switching does not resend them, and keeps them here.
  await state().open(other);
  expect(state().active!.id).toBe(id);
  expect(puts()).toHaveLength(1);

  title("Short ruler");
  expect(state().saveStatus).toBe("saving");
  expect(state().error).toBeUndefined();
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(savedTitle()).toBe("Short ruler");
  expect(state().error).toBeUndefined();
  expect(closeTab()).toBe(false);
  await state().open(other);
  expect(state().active!.id).toBe(other);
});

it("keeps a newer name through list refreshes and acknowledgements, sorted by name", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await state().open(a);
  const names = () => state().sessions.map(({ name }) => name);
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(names()).toEqual(["Alpha", "Beta"]));
  const write = server.hold("PATCH");
  state().rename("Zeta");
  expect(names()).toEqual(["Beta", "Zeta"]);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));

  // A refresh while the write is outstanding still reads the old name.
  window.dispatchEvent(new Event("focus"));
  await advance(100);
  expect(server.requests.at(-1)).toMatchObject({ method: "GET", id: undefined });
  expect(names()).toEqual(["Beta", "Zeta"]);

  // Renamed again before the first name is acknowledged.
  state().rename("Gamma");
  expect(names()).toEqual(["Beta", "Gamma"]);
  write.release();
  await vi.waitFor(() => expect(puts()).toHaveLength(2));
  expect(names()).toEqual(["Beta", "Gamma"]);
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  const stored = server.stored.get(a)!;
  expect(stored.name).toBe("Gamma");
  expect(state().sessions.find((session) => session.id === a)).toEqual({
    id: a,
    name: "Gamma",
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    revision: stored.revision,
    assembly: "hg38",
    trackCount: stored.snapshot.tracks.length,
  });
});

it("saves and closes the active session before an account change, which nothing interrupts", async () => {
  const id = server.add("Session", defaults());
  const other = server.add("Other", defaults());
  await state().open(id);
  setFontSize(14);
  let finish!: () => void;
  const change = vi.fn<() => Promise<void>>(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const closing = state().close({ next: change });
  await vi.waitFor(() => expect(change).toHaveBeenCalledOnce());
  expect(savedFontSize(id)).toBe(14);
  expect(state()).toMatchObject({ active: undefined, saveStatus: undefined });
  expect(shown.at(-1)).toBeUndefined();

  // A session opened during the change waits for it.
  const opening = state().open(other);
  await advance(500);
  expect(state().active).toBeUndefined();
  finish();
  expect(await closing).toBe("closed");
  await opening;
  expect(state().active!.id).toBe(other);
});

it("changes accounts only once unsaved edits are saved or discarded", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const change = vi.fn<() => void>();
  const write = server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  const closing = state().close({ next: change });
  write.fail();
  expect(await closing).toBe("unsaved");
  expect(change).not.toHaveBeenCalled();
  expect(state().active!.id).toBe(id);
  expect(state().error).toBe("Could not save “Session”. Its changes are kept here.");
  expect(stores().useBrowserStore.getState().fontSize).toBe(14);

  expect(await state().close({ discard: true, next: change })).toBe("closed");
  expect(change).toHaveBeenCalledOnce();
  expect(state().active).toBeUndefined();
  await advance(5000);
  expect(puts()).toHaveLength(1);
});

it("creates a session with the assembly's defaults after saving the active one", async () => {
  const a = server.add("A", defaults());
  await state().open(a);
  setFontSize(14);
  await state().create({ name: "  New analysis ", assembly: "hg38" });

  const created = state().active!;
  expect(created.name).toBe("New analysis");
  expect(server.stored.get(created.id)).toMatchObject({
    owner: "user_alice",
    snapshot: defaults(),
  });
  expect(savedFontSize(a)).toBe(14);
  expect(state().sessions.map(({ name }) => name)).toEqual(["A", "New analysis"]);
  expect(shown.at(-1)).toBe(created.id);

  await state().create({ name: "Mouse", assembly: "mm10" });
  const mouse = state().active!;
  expect(server.stored.get(mouse.id)?.snapshot).toEqual(snapshot(createStores("mm10")!));
  await state().open(created.id);
  await state().open(mouse.id);
  expect(state().active!.stores.useBrowserStore.getState().assembly.id).toBe("mm10");
  await state().create({ name: "Unknown", assembly: "mm39" });
  expect(state().error).toBe("The mm39 assembly is not supported.");
  expect(state().active!.id).toBe(mouse.id);
});

it("creates no session while the active one cannot be saved", async () => {
  const a = server.add("A", defaults());
  await state().open(a);
  const write = server.hold("PATCH");
  setFontSize(14);
  const creating = state().create({ name: "New session", assembly: "hg38" });
  await vi.waitFor(() => expect(puts()).toHaveLength(1));
  write.fail();
  await creating;

  expect(writes()).not.toContain("POST");
  expect(state().active!.id).toBe(a);
  expect(state().error).toBe("Could not save “A”. Its changes are kept here.");
  expect(state().sessions.map(({ name }) => name)).toEqual(["A"]);
});

it("lists sessions, retrying while unavailable", async () => {
  stop();
  server.add("Saved", defaults());
  server.fail("GET");
  start();
  await vi.waitFor(() => expect(state().status).toBe("unavailable"));
  await advance(5000);
  expect(state().status).toBe("ready");
  expect(state().sessions.map(({ name }) => name)).toEqual(["Saved"]);
});

it("aborts a request still reading its response when stopped", async () => {
  let signal: AbortSignal | undefined;
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    signal = init.signal!;
    // Like the platform fetch, aborting fails a body that is still arriving.
    const body = new ReadableStream({
      start(controller) {
        signal!.addEventListener("abort", () => controller.error(signal!.reason));
      },
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  });
  const opening = state().open(crypto.randomUUID());
  await advance(100);
  expect(signal?.aborted).toBe(false);
  stop();
  await opening;
  expect(signal!.aborted).toBe(true);
  expect(state()).toMatchObject({ active: undefined, pending: undefined, status: "loading" });
  stop = () => {};
});

it("never carries one account's session or pending write into an account changed elsewhere", async () => {
  const alices = server.add("Alice's", defaults());
  server.add("Bob's", defaults(), "user_bob");
  await state().open(alices);
  const oldStores = stores();
  server.hold("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(puts()).toHaveLength(1));

  // A change made elsewhere replaces the owner; the outstanding write is aborted.
  stop();
  server.user = "user_bob";
  start();
  await vi.waitFor(() => expect(state().status).toBe("ready"));
  expect(state().sessions.map(({ name }) => name)).toEqual(["Bob's"]);
  expect(state().active).toBeUndefined();

  oldStores.useBrowserStore.setState({ fontSize: 22 });
  await advance(3000);
  expect(writes()).toEqual(["PATCH"]);
  expect(savedFontSize(alices)).toBe(defaults().browser.fontSize);
});

it("asks before closing the tab only while edits are unsaved", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  expect(closeTab()).toBe(false);
  setFontSize(14);
  expect(closeTab()).toBe(true);
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(closeTab()).toBe(false);
});

function otherTab() {
  const tab = createSession({
    transport: createSessionTransport(),
    createStores,
    startStores,
    navigation: { show() {} },
  });
  const stopTab = tab.start();
  const tabState = () => tab.store.getState();
  return {
    state: tabState,
    setFontSize: (fontSize: number) =>
      tabState().active!.stores.useBrowserStore.setState({ fontSize }),
    stop: stopTab,
  };
}

function failNextWithConflict() {
  server
    .hold("PATCH")
    .respond(Response.json({ code: "CONFLICT", message: "Conflict" }, { status: 409 }));
}

it("merges concurrent edits from two tabs without conflict", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const tab = otherTab();
  try {
    await tab.state().open(id);
    tab.state().rename("Renamed in Tab B");
    await vi.waitFor(() => expect(tab.state().saveStatus).toBe("saved"));

    setFontSize(14);
    await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
    expect(server.stored.get(id)).toMatchObject({
      name: "Renamed in Tab B",
      revision: 3,
    });
    expect(savedFontSize(id)).toBe(14);
    expect(state().active!.name).toBe("Renamed in Tab B");
    expect(state().error).toBeUndefined();
    expect(closeTab()).toBe(false);
  } finally {
    tab.stop();
  }
});

it("reports an explicit server CONFLICT and saves over it only when asked", async () => {
  const id = server.add("Session", defaults());
  const other = server.add("Other", defaults());
  await state().open(id);
  const tab = otherTab();
  try {
    await tab.state().open(id);
    tab.setFontSize(15);
    await vi.waitFor(() => expect(tab.state().saveStatus).toBe("saved"));

    failNextWithConflict();
    setFontSize(14);
    await vi.waitFor(() => expect(state().saveStatus).toBe("conflict"));
    expect(savedFontSize(id)).toBe(15);
    expect(state().error).toBe(
      "Could not merge these changes after concurrent edits. Save them over the latest version, or close without saving.",
    );
    expect(state().active!.signal.aborted).toBe(false);
    expect(closeTab()).toBe(true);
    setFontSize(16);
    await advance(5000);
    expect(puts()).toHaveLength(2);

    await state().open(other);
    expect(state().active!.id).toBe(id);
    expect(await state().close()).toBe("unsaved");
    expect(stores().useBrowserStore.getState().fontSize).toBe(16);

    await state().overwrite();
    await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
    expect(savedFontSize(id)).toBe(16);
    expect(server.stored.get(id)).toMatchObject({ revision: 3 });
    expect(state().error).toBeUndefined();
    expect(closeTab()).toBe(false);
  } finally {
    tab.stop();
  }
});

it("discards edits in conflict when closed without saving", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const tab = otherTab();
  try {
    await tab.state().open(id);
    tab.setFontSize(15);
    await vi.waitFor(() => expect(tab.state().saveStatus).toBe("saved"));
    failNextWithConflict();
    setFontSize(14);
    await vi.waitFor(() => expect(state().saveStatus).toBe("conflict"));

    expect(await state().close({ discard: true })).toBe("closed");
    expect(state()).toMatchObject({ active: undefined, saveStatus: undefined });
    await state().open(id);
    expect(stores().useBrowserStore.getState().fontSize).toBe(15);
    expect(state().saveStatus).toBe("saved");
  } finally {
    tab.stop();
  }
});

it("abandons saving over a conflict once the session is closed without saving", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const tab = otherTab();
  try {
    await tab.state().open(id);
    tab.setFontSize(15);
    await vi.waitFor(() => expect(tab.state().saveStatus).toBe("saved"));
    failNextWithConflict();
    setFontSize(14);
    await vi.waitFor(() => expect(state().saveStatus).toBe("conflict"));

    const load = server.hold("GET");
    const overwriting = state().overwrite();
    await vi.waitFor(() => expect(server.requests.at(-1)?.method).toBe("GET"));
    expect(await state().close({ discard: true })).toBe("closed");
    await state().open(id);
    load.release();
    await overwriting;
    await advance(5000);

    expect(state().saveStatus).toBe("saved");
    expect(stores().useBrowserStore.getState().fontSize).toBe(15);
    expect(puts()).toHaveLength(2);
    expect(savedFontSize(id)).toBe(15);
  } finally {
    tab.stop();
  }
});

it("saves over a conflict once when asked twice, ignoring the later outdated load", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const tab = otherTab();
  try {
    await tab.state().open(id);
    tab.setFontSize(15);
    await vi.waitFor(() => expect(tab.state().saveStatus).toBe("saved"));
    failNextWithConflict();
    setFontSize(14);
    await vi.waitFor(() => expect(state().saveStatus).toBe("conflict"));

    const loaded = server.stored.get(id)!;
    const outdated = Response.json({
      id,
      name: loaded.name,
      createdAt: loaded.createdAt,
      updatedAt: loaded.updatedAt,
      revision: loaded.revision,
      assembly: loaded.snapshot.browser.assembly,
      trackCount: loaded.snapshot.tracks.length,
      snapshot: loaded.snapshot,
    });
    const first = server.hold("GET");
    const second = server.hold("GET");
    const loads = server.requests.filter(({ method }) => method === "GET").length;
    const overwriting = [state().overwrite(), state().overwrite()];
    await vi.waitFor(() =>
      expect(server.requests.filter(({ method }) => method === "GET")).toHaveLength(loads + 2),
    );
    first.release();
    await overwriting[0];
    await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
    expect(server.stored.get(id)).toMatchObject({ revision: 3 });
    second.respond(outdated);
    await overwriting[1];
    expect(state()).toMatchObject({ saveStatus: "saved", error: undefined });

    setFontSize(18);
    await vi.waitFor(() => expect(savedFontSize(id)).toBe(18));
    await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
    expect(server.stored.get(id)).toMatchObject({ revision: 4 });
    expect(puts()).toHaveLength(4);
  } finally {
    tab.stop();
  }
});

it("keeps retrying a lost write with the same saveId cleanly", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  server.lose("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  expect(savedFontSize(id)).toBe(14);

  await advance(1000);
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  expect(saveIds()[1]).toBe(saveIds()[0]);
  expect(savedFontSize(id)).toBe(14);
  expect(server.stored.get(id)).toMatchObject({ revision: 2 });
});

it("saves a write whose response was lost, once, before switching sessions", async () => {
  const a = server.add("A", defaults());
  const b = server.add("B", defaults());
  await state().open(a);
  server.lose("PATCH");
  setFontSize(14);
  await state().open(b);
  expect(state().active!.id).toBe(a);
  expect(state().error).toBe("Could not save “A”. Its changes are kept here.");

  setFontSize(16);
  await state().open(b);
  expect(state().active!.id).toBe(b);
  expect(savedFontSize(a)).toBe(16);
  expect(saveIds()[1]).toBe(saveIds()[0]);
  expect(server.stored.get(a)).toMatchObject({ revision: 3 });
});

it("changes accounts after a lost write once trying again saves it", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const change = vi.fn<() => void>();
  server.lose("PATCH");
  setFontSize(14);
  expect(await state().close({ next: change })).toBe("unsaved");
  expect(change).not.toHaveBeenCalled();
  expect(state().active!.id).toBe(id);

  expect(await state().close({ next: change })).toBe("closed");
  expect(change).toHaveBeenCalledOnce();
  expect(puts()).toHaveLength(2);
  expect(server.stored.get(id)).toMatchObject({ revision: 2 });
  expect(savedFontSize(id)).toBe(14);
});

it("reports a failed account change as failed, not as unsaved edits", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  const change = vi.fn<() => Promise<void>>(() => Promise.reject(new Error("Clerk is down")));
  expect(await state().close({ next: change })).toBe("failed");
  expect(change).toHaveBeenCalledOnce();
  expect(state().error).toBe("Could not change accounts. Try again.");

  // Once the store stops, closing cannot start; no edits failed to save.
  stop();
  expect(await state().close({ next: change })).toBe("failed");
  expect(change).toHaveBeenCalledOnce();
  start();
});

it("resends a lost write at once when its session is deleted, then stops writing", async () => {
  const id = server.add("Session", defaults());
  await state().open(id);
  server.lose("PATCH");
  setFontSize(14);
  await vi.waitFor(() => expect(state().saveStatus).toBe("retrying"));
  await state().remove(id);
  expect(state().active).toBeUndefined();
  expect(writes()).toEqual(["PATCH", "PATCH"]);
  await state().confirmDelete();
  await advance(5000);
  expect(writes()).toEqual(["PATCH", "PATCH", "DELETE"]);
  expect(server.stored.has(id)).toBe(false);
});

it("autosaves groups and visibility, restores them across switches, and keeps them in copies", async () => {
  const id = server.add("Grouped session", defaults());
  const other = server.add("Legacy session", defaults());
  await state().open(id);
  stores()
    .useTrackStore.getState()
    .createTrackSet({ id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"] });
  stores().useTrackStore.getState().setTrackVisibility("ccres", false);
  stores().useTrackStore.getState().updateTrackSet("annotations", { visible: false });
  expect(state().saveStatus).toBe("saving");
  await vi.waitFor(() => expect(state().saveStatus).toBe("saved"));
  const saved = server.stored.get(id)!.snapshot;
  expect(saved).toMatchObject({
    trackSets: [
      { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: false },
    ],
    hiddenTrackIds: ["ccres"],
  });
  await state().open(other);
  expect(stores().useTrackStore.getState().trackSets).toEqual([]);
  expect(stores().useTrackStore.getState().hiddenTrackIds).toEqual([]);
  await state().open(id);
  expect(snapshot(stores())).toEqual(saved);
  stores().useTrackStore.getState().updateTrackSet("annotations", { visible: true });
  await state().copy(id);
  expect(state().active!.id).not.toBe(id);
  expect(server.stored.get(state().active!.id)!.snapshot).toMatchObject({
    trackSets: [{ id: "annotations", visible: true }],
    hiddenTrackIds: ["ccres"],
  });
});
