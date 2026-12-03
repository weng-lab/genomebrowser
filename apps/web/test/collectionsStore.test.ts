import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStores } from "../features/assemblies/assemblies";
import { createCollectionsClient } from "../features/collections/client";
import { createCollectionsStore, type OpenSession } from "../features/collections/collectionsStore";
import type { Collection, SavedTrack } from "../features/collections/schema";

// The collections routes in memory, as far as these tests use them: listing, deleting saved
// tracks and collections. Each deletion is recorded.
function installCollectionsServer(tracks: SavedTrack[], collections: Collection[]) {
  const deletions: string[] = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const path = new URL(input, "http://localhost").pathname;
    if (path === "/api/collections" && (init.method ?? "GET") === "GET")
      return json({ tracks, collections });
    if (path === "/api/saved-tracks/delete") {
      const { ids } = JSON.parse(init.body as string) as { ids: string[] };
      deletions.push(...ids);
      tracks = tracks.filter(({ id }) => !ids.includes(id));
      collections = collections.map((c) => ({
        ...c,
        trackIds: c.trackIds.filter((id) => !ids.includes(id)),
      }));
      return json({ ids, sessionIds: [] });
    }
    const collection = /^\/api\/collections\/([^/]+)$/.exec(path)?.[1];
    if (collection && init.method === "DELETE") {
      deletions.push(collection);
      collections = collections.filter(({ id }) => id !== collection);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  });
  return { deletions };
}

const now = new Date("2026-12-01T00:00:00Z");
const saved = (id: string, title: string): SavedTrack => ({
  id,
  assembly: "hg38",
  entry: {
    type: "bigwig",
    base: { title, display: "full", height: 50, color: "#2266aa" },
    config: { url: "YOUR_URL_HERE" },
  },
  createdAt: now,
});
const liver = saved("8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e", "Liver enhancers");
const kidney = saved("9a1c7b4f-1f6a-4e7c-8d66-2e3b4c5d6e7f", "Kidney peaks");
const study: Collection = {
  id: "0b2d8c5a-2a7b-4f8d-9e77-3f4c5d6e7f80",
  assembly: "hg38",
  name: "Liver study",
  trackIds: [liver.id, kidney.id, "encode-aggregate-signals::dnase"],
  createdAt: now,
  updatedAt: now,
};

function open(): OpenSession {
  return { id: "session-1", name: "ENCODE signal review", stores: createStores("hg38")! };
}

describe("collections store", () => {
  let server: ReturnType<typeof installCollectionsServer>;
  beforeEach(() => {
    server = installCollectionsServer([liver, kidney], [study]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function storeWith(session: OpenSession | undefined) {
    return createCollectionsStore({
      client: createCollectionsClient(),
      assembly: "hg38",
      openSession: () => session,
      createSession: async () => undefined,
    }).store;
  }

  it("hides deleted tracks at once, restores them on Undo, and deletes them once the notice ends", async () => {
    const store = storeWith(undefined);
    await store.getState().load();

    await store.getState().deleteTracks([liver.id]);
    expect(store.getState().tracks.map(({ id }) => id)).toEqual([kidney.id]);
    expect(store.getState().collections[0].trackIds).not.toContain(liver.id);
    expect(store.getState().notice).toMatchObject({
      message: "Deleted Liver enhancers",
      undoable: true,
    });
    expect(server.deletions).toEqual([]);

    await store.getState().undo();
    expect(store.getState().tracks.map(({ id }) => id)).toEqual([liver.id, kidney.id]);
    expect(store.getState().notice?.message).toBe("Restored");

    await store.getState().deleteCollection(study.id);
    await store.getState().deleteTracks([kidney.id]);
    // A second deletion confirms the first.
    expect(server.deletions).toEqual([study.id]);
    await store.getState().dismiss();
    expect(server.deletions).toEqual([study.id, kidney.id]);
    expect(store.getState().collections).toEqual([]);
  });

  it("adds tracks to the open session in place, skipping those it has", async () => {
    const session = open();
    const store = storeWith(session);
    await store.getState().load();
    const ids = () => session.stores.useTrackStore.getState().tracks.map(({ base }) => base.id);
    const before = ids();

    await store.getState().addToSession(session, study.trackIds);
    expect(ids()).toEqual([...before, ...study.trackIds]);
    expect(store.getState().notice?.message).toBe("Added 3 tracks to ENCODE signal review");

    await store.getState().addToSession(session, [liver.id]);
    expect(ids()).toEqual([...before, ...study.trackIds]);
    expect(store.getState().notice?.message).toBe(
      "Liver enhancers is already in ENCODE signal review",
    );
  });
});
