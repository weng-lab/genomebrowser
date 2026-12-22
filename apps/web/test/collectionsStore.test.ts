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
const heart = track("a72d8c5b-2a7b-4f8d-9e77-4a5b6c7d8e9f", "Heart DNase");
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
// `holdRemoval` holds the answer to the removal of a track, which the server has already made,
// until the function it returns is called. `holdList` holds the next listing the same way; it
// lists the collections as they were when it was asked for. `lists` counts listings, and
// `failLists` answers every later one with an error of that status.
function installCollectionsServer(collections: Collection[]) {
  const deletions: string[] = [];
  let lists = 0;
  let failing: number | undefined;
  let held: { trackId: string; answer: Promise<void> } | undefined;
  let heldList: Promise<void> | undefined;
  const hold = () => {
    let release = () => {};
    const answer = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { answer, release };
  };
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const update = (id: string, change: (collection: Collection) => Collection) => {
    collections = collections.map((each) => (each.id === id ? change(each) : each));
    return collections.find((each) => each.id === id)!;
  };
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const path = new URL(input, "http://localhost").pathname;
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    if (path === "/api/collections" && (init.method ?? "GET") === "GET") {
      lists++;
      if (failing)
        return new Response(JSON.stringify({ code: "UNAUTHENTICATED", message: "Sign in" }), {
          status: failing,
        });
      const answer = json({ collections });
      const waiting = heldList;
      heldList = undefined;
      if (waiting) await waiting;
      return answer;
    }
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
      const answer = json({ collection, removed: ids });
      if (held && ids.includes(held.trackId)) await held.answer;
      return answer;
    }
    if (id && init.method === "DELETE") {
      deletions.push(id);
      collections = collections.filter((each) => each.id !== id);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  });
  return {
    deletions,
    get lists() {
      return lists;
    },
    /** Change the collections, as another tab or an agent does. */
    setCollections(next: Collection[]) {
      collections = next;
    },
    failLists(status: number) {
      failing = status;
    },
    holdRemoval(trackId: string) {
      const { answer, release } = hold();
      held = { trackId, answer };
      return release;
    },
    holdList() {
      const { answer, release } = hold();
      heldList = answer;
      return release;
    },
  };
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

  it("hides and sends every removal made while an earlier one is still being deleted", async () => {
    server = installCollectionsServer([{ ...study, tracks: [liver, kidney, heart] }]);
    const store = storeFor();
    await store.getState().load();
    const release = server.holdRemoval(liver.id);

    await store.getState().removeTracks(study.id, [liver.id]);
    // Each removal sends the one before it; the server holds Liver's open.
    const second = store.getState().removeTracks(study.id, [kidney.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Heart DNase"]);
    const third = store.getState().removeTracks(study.id, [heart.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);

    release();
    await Promise.all([second, third]);
    expect(titles(store.getState().collections[0])).toEqual([]);
    await store.getState().dismiss();
    expect(server.deletions).toEqual([liver.id, kidney.id, heart.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);
  });

  it("keeps tracks removed when an earlier removal's answer arrives after a later one's", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdRemoval(liver.id);

    await store.getState().removeTracks(study.id, [liver.id]);
    // Sends Liver's removal, which the server makes but holds the answer to. Hiding the page then
    // sends Kidney's at once, and its answer arrives first.
    const second = store.getState().removeTracks(study.id, [kidney.id]);
    await vi.waitFor(() => expect(server.deletions).toEqual([liver.id]));
    await store.getState().dismiss({ keepalive: true });
    release();
    await second;

    expect(server.deletions).toEqual([liver.id, kidney.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);
  });

  it("keeps a change made while a refresh was on its way, rather than the older list", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdList();

    // The refresh lists Liver, but its answer arrives only after Liver's removal is done.
    const refreshing = store.getState().load();
    await store.getState().removeTracks(study.id, [liver.id]);
    await store.getState().dismiss();
    release();
    await refreshing;

    expect(server.deletions).toEqual([liver.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
  });

  it("lists once more after the list on its way when refreshes overlap, showing the newest", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdList();

    // An agent renames the collection while the first refresh is on its way, then the tab hears
    // of two changes at once.
    const first = store.getState().load();
    server.setCollections([{ ...study, name: "Renamed study" }]);
    const second = store.getState().load();
    const third = store.getState().load();
    release();
    await Promise.all([first, second, third]);

    expect(store.getState().collections[0].name).toBe("Renamed study");
    expect(server.lists).toBe(3);
  });

  it("keeps the collections shown when a refresh fails, unless the user has signed out", async () => {
    const store = storeFor();
    await store.getState().load();

    server.failLists(503);
    await store.getState().load();
    expect(store.getState().status).toBe("ready");
    expect(titles(store.getState().collections[0])).toEqual(["Liver enhancers", "Kidney peaks"]);

    server.failLists(401);
    await store.getState().load();
    expect(store.getState().status).toBe("signed-out");
  });

  it("is unavailable when the first list fails", async () => {
    server.failLists(503);
    const store = storeFor();
    await store.getState().load();
    expect(store.getState().status).toBe("unavailable");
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

  it("lists the default collection last, after collections made after it", async () => {
    const saved: Collection = {
      ...study,
      id: "1c3e9d6b-3b8c-4a9e-8f88-5a6b7c8d9e01",
      name: defaultCollectionName,
      isDefault: true,
    };
    const later: Collection = { ...study, id: "2d4fae7c-4c9d-4bae-9a99-6b7c8d9e0f12" };
    server = installCollectionsServer([saved, later]);
    const store = storeFor();
    await store.getState().load();

    expect(store.getState().collections.map(({ id }) => id)).toEqual([later.id, saved.id]);
  });
});
