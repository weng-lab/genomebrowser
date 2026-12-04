import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCollectionsClient } from "../features/collections/client";
import { createCollectionsStore } from "../features/collections/collectionsStore";
import {
  defaultCollectionName,
  type Collection,
  type CollectionTrack,
  type NewTrack,
} from "../features/collections/schema";

const now = new Date("2026-12-01T00:00:00Z");
const track = (id: string, title: string): CollectionTrack => ({
  id,
  entry: {
    type: "bigwig",
    base: { title, display: "full", height: 50, color: "#2266aa" },
    config: { url: "YOUR_URL_HERE" },
  },
});
const liver = track("8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e", "Liver enhancers");
const kidney = track("9a1c7b4f-1f6a-4e7c-8d66-2e3b4c5d6e7f", "Kidney peaks");
const study: Collection = {
  id: "0b2d8c5a-2a7b-4f8d-9e77-3f4c5d6e7f80",
  assembly: "hg38",
  name: "Liver study",
  isDefault: false,
  tracks: [liver, kidney],
  createdAt: now,
  updatedAt: now,
};

// The collections routes in memory, as far as these tests use them. Each deletion is recorded.
function installCollectionsServer(collections: Collection[]) {
  const deletions: string[] = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const update = (id: string, change: (collection: Collection) => Collection) => {
    collections = collections.map((each) => (each.id === id ? change(each) : each));
    return collections.find((each) => each.id === id)!;
  };
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const path = new URL(input, "http://localhost").pathname;
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    if (path === "/api/collections" && (init.method ?? "GET") === "GET")
      return json({ collections });
    if (path === "/api/collections/default/tracks") {
      const tracks = (body.tracks as NewTrack[]).map((each) => ({
        ...each,
        id: crypto.randomUUID(),
      }));
      collections.push({
        ...study,
        id: crypto.randomUUID(),
        name: defaultCollectionName,
        isDefault: true,
        tracks,
      });
      return json({ collection: collections.at(-1), added: tracks.map(({ id }) => id) });
    }
    const [, id, action] = /^\/api\/collections\/([^/]+)(?:\/tracks\/(remove))?$/.exec(path) ?? [];
    if (action === "remove") {
      const ids = body.trackIds as string[];
      deletions.push(...ids);
      const collection = update(id, (each) => ({
        ...each,
        tracks: each.tracks.filter((each) => !ids.includes(each.id)),
      }));
      return json({ collection, removed: ids });
    }
    if (id && init.method === "DELETE") {
      deletions.push(id);
      collections = collections.filter((each) => each.id !== id);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  });
  return { deletions };
}

describe("collections store", () => {
  let server: ReturnType<typeof installCollectionsServer>;
  beforeEach(() => {
    server = installCollectionsServer([study]);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const storeFor = () =>
    createCollectionsStore({ client: createCollectionsClient(), assembly: "hg38" });
  const titles = (collection: Collection | undefined) =>
    collection?.tracks.map(({ entry }) => entry.base.title);

  it("hides removed tracks and deleted collections at once, restores them on Undo, and deletes them once the notice ends", async () => {
    const store = storeFor();
    await store.getState().load();

    await store.getState().removeTracks(study.id, [liver.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
    expect(store.getState().notice).toMatchObject({
      message: "Removed Liver enhancers from Liver study",
      undoable: true,
    });
    expect(server.deletions).toEqual([]);

    await store.getState().undo();
    expect(titles(store.getState().collections[0])).toEqual(["Liver enhancers", "Kidney peaks"]);
    expect(store.getState().notice?.message).toBe("Restored");

    await store.getState().removeTracks(study.id, [kidney.id]);
    await store.getState().deleteCollection(study.id);
    // A second deletion confirms the first.
    expect(server.deletions).toEqual([kidney.id]);
    expect(store.getState().collections).toEqual([]);
    await store.getState().dismiss();
    expect(server.deletions).toEqual([kidney.id, study.id]);
  });

  it("saves tracks to the default collection, and Undo takes them out", async () => {
    const store = storeFor();
    await store.getState().load();

    await store.getState().addTracks(undefined, [{ entry: liver.entry }]);
    const saved = store.getState().collections.find(({ isDefault }) => isDefault);
    expect(titles(saved)).toEqual(["Liver enhancers"]);
    expect(store.getState().notice).toMatchObject({
      message: `Added Liver enhancers to ${defaultCollectionName}`,
      undoable: true,
    });

    await store.getState().undo();
    expect(titles(store.getState().collections.find(({ isDefault }) => isDefault))).toEqual([]);
  });
});
