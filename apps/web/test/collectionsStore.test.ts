import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCollectionsClient } from "../features/collections/client";
import { createCollectionsStore, type TrashItems } from "../features/collections/collectionsStore";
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

// The collections routes in memory, as far as these tests use them. Deleted collections and
// removed tracks wait in `trash` until restored or deleted forever; each removal is recorded with
// whether it was permanent. `holdRemoval` holds the answer to the removal of a track, which the
// server has already made, until the function it returns is called. `holdList` holds the next
// listing the same way; it lists the collections as they were when it was asked for. `lists`
// counts listings, and `failLists` answers every later one with an error of that status.
// `holdTrash`, `trashLists`, and `failTrash` do the same for Recently deleted's listings.
function installCollectionsServer(collections: Collection[]) {
  const removals: { id: string; permanently: boolean }[] = [];
  const trash = {
    collections: [] as Collection[],
    tracks: [] as { collectionId: string; track: CollectionTrack; index: number }[],
  };
  let lists = 0;
  let failing: number | undefined;
  let trashLists = 0;
  let failingTrash = false;
  let heldTrash: Promise<void> | undefined;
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
  const deletedAt = now.toISOString();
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
    if (path === "/api/collections/trash" && init.method === "DELETE") {
      const emptied = { collections: trash.collections.length, tracks: trash.tracks.length };
      trash.collections = [];
      trash.tracks = [];
      return json(emptied);
    }
    if (path === "/api/collections/trash") {
      trashLists++;
      if (failingTrash)
        return new Response(JSON.stringify({ message: "Unavailable" }), { status: 503 });
      const answer = json({
        collections: trash.collections.map(({ id, name, tracks }) => ({
          id,
          name,
          trackCount: tracks.length,
          deletedAt,
        })),
        tracks: trash.tracks.map(({ collectionId, track }) => ({
          ...track,
          collectionId,
          collectionName: collections.find(({ id }) => id === collectionId)!.name,
          deletedAt,
        })),
      });
      const waiting = heldTrash;
      heldTrash = undefined;
      if (waiting) await waiting;
      return answer;
    }
    if (path === "/api/collections/trash/restore") {
      const { collectionIds = [], trackIds = [] } = body as TrashItems;
      const back = trash.collections.filter(({ id }) => collectionIds.includes(id));
      trash.collections = trash.collections.filter((each) => !back.includes(each));
      collections = [...collections, ...back];
      const returning = trash.tracks.filter(({ track }) => trackIds.includes(track.id));
      trash.tracks = trash.tracks.filter((each) => !returning.includes(each));
      for (const { collectionId, track, index } of returning)
        update(collectionId, (each) => ({
          ...each,
          tracks: each.tracks.toSpliced(index, 0, track),
        }));
      const touched = new Set([
        ...back.map(({ id }) => id),
        ...returning.map(({ collectionId }) => collectionId),
      ]);
      return json({ collections: collections.filter(({ id }) => touched.has(id)) });
    }
    if (path === "/api/collections/trash/delete") {
      const { collectionIds = [], trackIds = [] } = body as TrashItems;
      trash.collections = trash.collections.filter(({ id }) => !collectionIds.includes(id));
      trash.tracks = trash.tracks.filter(({ track }) => !trackIds.includes(track.id));
      return new Response(null, { status: 204 });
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
      const permanently = body.permanently === true;
      removals.push(...ids.map((each) => ({ id: each, permanently })));
      const before = collections.find((each) => each.id === id)!.tracks;
      if (!permanently)
        for (const [index, track] of before.entries())
          if (ids.includes(track.id)) trash.tracks.push({ collectionId: id, track, index });
      const collection = update(id, (each) => ({
        ...each,
        tracks: each.tracks.filter((each) => !ids.includes(each.id)),
      }));
      const answer = json({
        collection,
        removed: ids.filter((each) => before.some((track) => track.id === each)),
      });
      if (held && ids.includes(held.trackId)) await held.answer;
      return answer;
    }
    if (id && init.method === "DELETE") {
      removals.push({ id, permanently: false });
      trash.collections.push(collections.find((each) => each.id === id)!);
      collections = collections.filter((each) => each.id !== id);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  });
  return {
    removals,
    trash,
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
    get trashLists() {
      return trashLists;
    },
    failTrash() {
      failingTrash = true;
    },
    holdTrash() {
      const { answer, release } = hold();
      heldTrash = answer;
      return release;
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

  it("sends removed tracks and deleted collections to Recently deleted at once, and Undo restores them to their place", async () => {
    const store = storeFor();
    await store.getState().load();

    await store.getState().removeTracks(study.id, [liver.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
    expect(server.removals).toEqual([{ id: liver.id, permanently: false }]);
    expect(store.getState().notice).toMatchObject({
      message: "Removed Liver enhancers from Liver study",
      undoable: true,
    });

    await store.getState().undo();
    expect(titles(store.getState().collections[0])).toEqual(["Liver enhancers", "Kidney peaks"]);
    expect(store.getState().notice?.message).toBe("Restored");

    await store.getState().deleteCollection(study.id);
    expect(store.getState().collections).toEqual([]);
    expect(server.trash.collections.map(({ id }) => id)).toEqual([study.id]);
    await store.getState().undo();
    expect(store.getState().collections.map(({ id }) => id)).toEqual([study.id]);
    expect(server.trash.collections).toEqual([]);
  });

  it("hides a deletion until the server answers, and keeps tracks removed when an earlier removal's answer arrives after a later one's", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdRemoval(liver.id);

    const first = store.getState().removeTracks(study.id, [liver.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
    await store.getState().removeTracks(study.id, [kidney.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);
    release();
    await first;

    expect(server.removals.map(({ id }) => id)).toEqual([liver.id, kidney.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);
  });

  it("keeps a change made while a refresh was on its way, rather than the older list", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdList();

    // The refresh lists Liver, but its answer arrives only after Liver's removal is done.
    const refreshing = store.getState().load();
    await store.getState().removeTracks(study.id, [liver.id]);
    release();
    await refreshing;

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

  it("lists Recently deleted, keeps it current, and restores or deletes forever from it", async () => {
    server = installCollectionsServer([{ ...study, tracks: [liver, kidney, heart] }]);
    const store = storeFor();
    await store.getState().load();
    await store.getState().loadTrash();
    expect(store.getState().trash).toEqual({
      status: "ready",
      trash: { collections: [], tracks: [] },
    });

    // A view lists it, so each deletion lists it again.
    await store.getState().removeTracks(study.id, [liver.id]);
    await store.getState().removeTracks(study.id, [heart.id]);
    const listed = () => {
      const { trash } = store.getState();
      return trash.status === "ready"
        ? trash.trash.tracks.map(({ entry }) => entry.base.title)
        : undefined;
    };
    expect(listed()).toEqual(["Liver enhancers", "Heart DNase"]);

    await store.getState().restore({ trackIds: [liver.id] });
    expect(titles(store.getState().collections[0])).toEqual(["Liver enhancers", "Kidney peaks"]);
    expect(store.getState().notice?.message).toBe("Restored Liver enhancers");
    expect(listed()).toEqual(["Heart DNase"]);

    await store.getState().deleteForever({ trackIds: [heart.id] });
    expect(store.getState().notice).toMatchObject({
      message: "Deleted Heart DNase forever",
      undoable: false,
    });
    expect(listed()).toEqual([]);
  });

  it("offers no Undo for a removal another tab already made", async () => {
    const tab = storeFor();
    const other = storeFor();
    await tab.getState().load();
    await other.getState().load();

    await other.getState().removeTracks(study.id, [liver.id]);
    await tab.getState().removeTracks(study.id, [liver.id]);

    expect(titles(tab.getState().collections[0])).toEqual(["Kidney peaks"]);
    expect(tab.getState().notice?.undoable).toBe(false);
  });

  it("empties Recently deleted in one request, reporting what it deleted", async () => {
    const store = storeFor();
    await store.getState().load();
    await store.getState().loadTrash();
    await store.getState().removeTracks(study.id, [liver.id]);
    await store.getState().deleteCollection(study.id);

    await store.getState().emptyTrash();

    expect(store.getState().notice?.message).toBe("Deleted 2 items forever");
    expect(store.getState().trash).toEqual({
      status: "ready",
      trash: { collections: [], tracks: [] },
    });
  });

  it("lists Recently deleted once more after the list on its way when refreshes overlap, showing the newest", async () => {
    const store = storeFor();
    await store.getState().load();
    await store.getState().loadTrash();
    const release = server.holdTrash();

    // A list is on its way when another tab removes a track, and this tab hears of it twice.
    const first = store.getState().loadTrash();
    server.trash.tracks.push({ collectionId: study.id, track: liver, index: 0 });
    const second = store.getState().loadTrash();
    const third = store.getState().loadTrash();
    release();
    await Promise.all([first, second, third]);

    const { trash } = store.getState();
    expect(trash.status === "ready" && trash.trash.tracks.map(({ id }) => id)).toEqual([liver.id]);
    expect(server.trashLists).toBe(3);
  });

  it("keeps Recently deleted shown when a refresh fails, and fails only a first list", async () => {
    const store = storeFor();
    await store.getState().load();
    await store.getState().removeTracks(study.id, [liver.id]);
    await store.getState().loadTrash();

    server.failTrash();
    await store.getState().loadTrash();
    const { trash } = store.getState();
    expect(trash.status === "ready" && trash.trash.tracks.map(({ id }) => id)).toEqual([liver.id]);

    const other = storeFor();
    await other.getState().loadTrash();
    expect(other.getState().trash).toEqual({ status: "failed" });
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
    // Taking back an add leaves nothing in Recently deleted.
    expect(server.removals.map(({ permanently }) => permanently)).toEqual([true]);
    expect(server.trash.tracks).toEqual([]);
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
