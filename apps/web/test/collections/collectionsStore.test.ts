import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { maxTrackMetadataBytes } from "../../features/browser/trackMetadata";
import { createCollectionsClient } from "../../features/collections/client";
import {
  createCollectionsStore,
  type CollectionsStore,
  type TrashItems,
} from "../../features/collections/collectionsStore";
import type {
  Collection,
  CollectionTrack,
  NewTrack,
  TrackEdit,
  TrackEntry,
  TrackPlace,
} from "../../features/collections/schema";
import { applyTrackChange } from "../../features/collections/trackChanges";
import { placeTracks } from "../../features/collections/trackOrder";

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
  builtIn: null,
  tracks: [liver, kidney],
  createdAt: now,
  updatedAt: now,
};

const customTracks: Collection = {
  ...study,
  id: "1c3e9d6b-3b8c-4a9e-8f88-5a6b7c8d9e01",
  name: "My custom tracks",
  builtIn: "customTracks",
  tracks: [],
};
const defaultTracks: Collection = {
  ...study,
  id: "3e5abf8d-5dae-4cbf-8aaa-7c8d9e0f1a23",
  name: "Default tracks",
  builtIn: "defaultTracks",
  tracks: [heart],
};

// The collections routes in memory, as far as these tests use them. Deleted collections and
// removed tracks wait in `trash` until restored or deleted forever; each removal is recorded with
// whether it was permanent. `holdRemoval` holds the removal of a track, or the deletion of a
// collection, before the server makes it, until the function it returns is called. `holdList` holds the answer to the next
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
  let held: { id: string; answer: Promise<void> } | undefined;
  let heldList: Promise<void> | undefined;
  const editRequests: TrackEdit[][] = [];
  /** What each reorder was asked for, and how the next is answered, as for edits. */
  const reorderRequests: { trackIds: string[]; to: TrackPlace }[] = [];
  let reorderAnswer: { held?: Promise<void>; refused?: boolean; answer?: Promise<void> } = {};
  let editsAnswer: { held?: Promise<void>; refusal?: { status: number; message: string } } = {};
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
    const editing = /^\/api\/collections\/([^/]+)\/tracks$/.exec(path)?.[1];
    if (editing && (init.method === "POST" || init.method === "PUT")) {
      const replacing = init.method === "PUT";
      const added = (body.tracks as NewTrack[]).map((each) => ({
        ...each,
        id: crypto.randomUUID(),
      }));
      const before = collections.find(({ id }) => id === editing)!.tracks;
      if (replacing)
        trash.tracks.push(
          ...before.map((track, index) => ({ collectionId: editing, track, index })),
        );
      const collection = update(editing, (each) => ({
        ...each,
        tracks: [...(replacing ? [] : each.tracks), ...added],
      }));
      return json({
        collection,
        added: added.map(({ id }) => id),
        ...(replacing && { replaced: before.map(({ id }) => id) }),
      });
    }
    if (editing && init.method === "PATCH") {
      const { edits } = body as { edits: TrackEdit[] };
      editRequests.push(edits);
      const { held: waiting, refusal } = editsAnswer;
      editsAnswer = {};
      if (refusal)
        return new Response(JSON.stringify({ code: "LIMIT", message: refusal.message }), {
          status: refusal.status,
        });
      const changes = new Map(edits.map(({ trackId, change }) => [trackId, change]));
      const answer = json(
        update(editing, (each) => ({
          ...each,
          tracks: each.tracks.map((track) => ({
            ...track,
            entry: applyTrackChange(track.entry, changes.get(track.id) ?? {}),
          })),
        })),
      );
      if (waiting) await waiting;
      return answer;
    }
    const [, id, action] =
      /^\/api\/collections\/([^/]+)(?:\/tracks\/(remove|copy|move|reorder|undo-replace))?$/.exec(
        path,
      ) ?? [];
    if (action === "reorder") {
      const { trackIds, to } = body as { trackIds: string[]; to: TrackPlace };
      reorderRequests.push({ trackIds, to });
      const { held: waiting, refused, answer: answering } = reorderAnswer;
      reorderAnswer = {};
      if (waiting) await waiting;
      if (refused) return new Response(JSON.stringify({ message: "Unavailable" }), { status: 503 });
      if (!collections.some((each) => each.id === id))
        return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
      const answer = json(
        update(id, (each) => {
          const ids = each.tracks.map((track) => track.id);
          const order = placeTracks(ids, trackIds, to)!;
          return { ...each, tracks: order.map((trackId) => each.tracks[ids.indexOf(trackId)]) };
        }),
      );
      if (answering) await answering;
      return answer;
    }
    if (action === "undo-replace") {
      const { added, replaced } = body as { added: string[]; replaced: string[] };
      const returning = trash.tracks.filter(({ track }) => replaced.includes(track.id));
      trash.tracks = trash.tracks.filter((each) => !returning.includes(each));
      return json(
        update(id, (each) => ({
          ...each,
          tracks: [
            ...returning.map(({ track }) => track),
            ...each.tracks.filter((track) => !added.includes(track.id)),
          ],
        })),
      );
    }
    if (action === "copy" || action === "move") {
      const { to, trackIds } = body as { to: string; trackIds: string[] };
      const moving = action === "move";
      const taken = collections
        .find((each) => each.id === id)!
        .tracks.filter((each) => trackIds.includes(each.id));
      const given = moving ? taken : taken.map((each) => ({ ...each, id: crypto.randomUUID() }));
      const from = update(id, (each) =>
        moving ? { ...each, tracks: each.tracks.filter((track) => !taken.includes(track)) } : each,
      );
      const target = update(to, (each) => ({ ...each, tracks: [...each.tracks, ...given] }));
      const ids = given.map((each) => each.id);
      return json(moving ? { from, to: target, moved: ids } : { collection: target, added: ids });
    }
    if (action === "remove") {
      const ids = body.trackIds as string[];
      const permanently = body.permanently === true;
      removals.push(...ids.map((each) => ({ id: each, permanently })));
      if (held && ids.includes(held.id)) await held.answer;
      const before = collections.find((each) => each.id === id)!.tracks;
      if (!permanently)
        for (const [index, track] of before.entries())
          if (ids.includes(track.id)) trash.tracks.push({ collectionId: id, track, index });
      const collection = update(id, (each) => ({
        ...each,
        tracks: each.tracks.filter((each) => !ids.includes(each.id)),
      }));
      return json({
        collection,
        removed: ids.filter((each) => before.some((track) => track.id === each)),
      });
    }
    if (id && init.method === "DELETE") {
      removals.push({ id, permanently: false });
      if (held?.id === id) await held.answer;
      trash.collections.push(collections.find((each) => each.id === id)!);
      collections = collections.filter((each) => each.id !== id);
      return new Response(null, { status: 204 });
    }
    return new Response(JSON.stringify({ message: "unexpected" }), { status: 500 });
  });
  return {
    removals,
    trash,
    /** The edits of each request, in order. */
    editRequests,
    reorderRequests,
    /** Holds the next reorder, before the server makes it, or refuses it once released. */
    holdReorder({ refused = false } = {}) {
      const { answer, release } = hold();
      reorderAnswer = { held: answer, refused };
      return release;
    },
    /** Holds the answer to the next reorder, which the server has already made. */
    holdReorderAnswer() {
      const { answer, release } = hold();
      reorderAnswer = { answer };
      return release;
    },
    /** Answers the next edits with an error, saving nothing. */
    refuseEdits(status: number, message: string) {
      editsAnswer = { refusal: { status, message } };
    },
    /** Holds the answer to the next edits, which the server has already made. */
    holdEdits() {
      const { answer, release } = hold();
      editsAnswer = { held: answer };
      return release;
    },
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
    holdRemoval(id: string) {
      const { answer, release } = hold();
      held = { id, answer };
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

  it("hides removals while they wait for the server, which takes them in turn", async () => {
    const store = storeFor();
    await store.getState().load();
    const release = server.holdRemoval(liver.id);

    const first = store.getState().removeTracks(study.id, [liver.id]);
    expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
    const second = store.getState().removeTracks(study.id, [kidney.id]);
    expect(titles(store.getState().collections[0])).toEqual([]);
    release();
    await Promise.all([first, second]);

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

  it("adds tracks to a collection, and Undo takes them out", async () => {
    server = installCollectionsServer([customTracks]);
    const store = storeFor();
    await store.getState().load();

    await store.getState().addTracks(customTracks.id, [{ entry: liver.entry }]);
    expect(titles(store.getState().collections[0])).toEqual(["Liver enhancers"]);
    expect(store.getState().notice).toMatchObject({
      message: "Added Liver enhancers to My custom tracks",
      undoable: true,
    });

    await store.getState().undo();
    expect(titles(store.getState().collections[0])).toEqual([]);
    // Taking back an add leaves nothing in Recently deleted.
    expect(server.removals.map(({ permanently }) => permanently)).toEqual([true]);
    expect(server.trash.tracks).toEqual([]);
  });

  it("replaces a collection's tracks, and Undo brings them all back, with the edits they had", async () => {
    // More tracks than one request can add, the first with an edit still on its way and the second
    // with one the server refused.
    const many = Array.from({ length: 450 }, (_, index) =>
      track(crypto.randomUUID(), `Track ${index}`),
    );
    const [saved, refused] = many;
    server = installCollectionsServer([{ ...study, tracks: many }]);
    const store = storeFor();
    await store.getState().load();
    const { editTracks, retryEdits, replaceTracks } = store.getState();
    const retitle = (title: string) => (entry: TrackEntry) => ({
      ...entry,
      base: { ...entry.base, title },
    });
    server.refuseEdits(409, "Too big");
    editTracks(study.id, [refused.id], retitle("Refused"));
    await vi.waitFor(() =>
      expect(store.getState().edits[refused.id]).toMatchObject({ state: "failed" }),
    );
    editTracks(study.id, [saved.id], retitle("Edited"));

    expect(await replaceTracks(study.id, [{ entry: heart.entry }])).toBe(true);
    expect(titles(store.getState().collections[0])).toEqual(["Heart DNase"]);
    expect(store.getState().edits).toEqual({});
    expect(store.getState().notice).toMatchObject({
      message: "Replaced the tracks in Liver study with Heart DNase",
      undoable: true,
    });
    expect(server.trash.tracks).toHaveLength(many.length);

    await store.getState().undo();
    expect(store.getState().notice).toMatchObject({ message: "Restored", severity: "info" });
    expect(titles(store.getState().collections[0])).toEqual([
      "Edited",
      "Refused",
      ...many.slice(2).map(({ entry }) => entry.base.title),
    ]);
    expect(store.getState().edits).toEqual({
      [refused.id]: { state: "failed", message: "Too big" },
    });
    // The new track is gone for good, and the refused edit can still be saved.
    expect(server.trash.tracks).toEqual([]);
    await retryEdits([refused.id]);
    expect(store.getState().edits).toEqual({});
  });

  it("lists the built-in collections last, after collections made after them", async () => {
    const later: Collection = { ...study, id: "2d4fae7c-4c9d-4bae-9a99-6b7c8d9e0f12" };
    server = installCollectionsServer([defaultTracks, customTracks, later]);
    const store = storeFor();
    await store.getState().load();

    expect(store.getState().collections.map(({ id }) => id)).toEqual([
      later.id,
      customTracks.id,
      defaultTracks.id,
    ]);
  });

  describe("order", () => {
    const four: Collection = {
      ...study,
      tracks: [liver, kidney, heart, track("b83e9d6c-3b8c-4a9e-8f88-5b6c7d8e9fa0", "Lung ATAC")],
    };
    const [, , , lung] = four.tracks;
    const start = ["Liver enhancers", "Kidney peaks", "Heart DNase", "Lung ATAC"];
    async function open() {
      server.setCollections([four]);
      const store = storeFor();
      await store.getState().load();
      return { store, shown: () => titles(store.getState().collections[0]) };
    }

    it("shows moves at once, saves them in turn, and takes the last back with Undo", async () => {
      const { store, shown } = await open();
      const release = server.holdReorder();
      const first = store.getState().reorderTracks(study.id, [liver.id, heart.id], "end");
      const second = store.getState().reorderTracks(study.id, [lung.id], { before: kidney.id });
      const moved = ["Lung ATAC", "Kidney peaks", "Liver enhancers", "Heart DNase"];
      expect(shown()).toEqual(moved);
      expect(server.reorderRequests).toHaveLength(1);

      // A list from before either is saved leaves them where they were put.
      await store.getState().load();
      expect(shown()).toEqual(moved);
      release();
      await Promise.all([first, second]);
      expect(server.reorderRequests).toHaveLength(2);
      expect(shown()).toEqual(moved);
      expect(store.getState().notice).toMatchObject({ message: "Moved Lung ATAC", undoable: true });

      await store.getState().undo();
      expect(shown()).toEqual(["Kidney peaks", "Lung ATAC", "Liver enhancers", "Heart DNase"]);
    });

    it("puts tracks back where they were when their move can't be saved, keeping a later one", async () => {
      const { store, shown } = await open();
      const release = server.holdReorder({ refused: true });
      const first = store.getState().reorderTracks(study.id, [lung.id], "start");
      const second = store.getState().reorderTracks(study.id, [liver.id], "end");
      expect(shown()).toEqual(["Lung ATAC", "Kidney peaks", "Heart DNase", "Liver enhancers"]);
      release();
      await first;
      expect(store.getState().notice).toMatchObject({ severity: "error" });
      await second;
      expect(shown()).toEqual(["Kidney peaks", "Heart DNase", "Lung ATAC", "Liver enhancers"]);
    });

    it("keeps a track removed when tracks are moved before the server takes the removal", async () => {
      const { store, shown } = await open();
      const remove = server.holdRemoval(kidney.id);
      const answerMove = server.holdReorderAnswer();
      const removing = store.getState().removeTracks(study.id, [kidney.id]);
      await vi.waitFor(() => expect(server.removals).toHaveLength(1));
      const moving = store.getState().reorderTracks(study.id, [liver.id], "end");
      const moved = ["Heart DNase", "Lung ATAC", "Liver enhancers"];
      expect(shown()).toEqual(moved);
      remove();
      await removing;
      answerMove();
      await moving;
      expect(shown()).toEqual(moved);
    });

    it("keeps a collection deleted when a move's Undo reaches the server before the deletion", async () => {
      const { store } = await open();
      await store.getState().reorderTracks(study.id, [liver.id], "end");
      const remove = server.holdRemoval(study.id);
      const answerUndo = server.holdReorderAnswer();
      const deleting = store.getState().deleteCollection(study.id);
      await vi.waitFor(() => expect(server.removals).toHaveLength(1));
      const undoing = store.getState().undo();
      remove();
      await deleting;
      answerUndo();
      await undoing;
      expect(store.getState().collections).toEqual([]);
    });

    it("keeps a track that Undo restores while a move is on its way", async () => {
      const { store, shown } = await open();
      await store.getState().removeTracks(study.id, [kidney.id]);
      const answerMove = server.holdReorderAnswer();
      const moving = store.getState().reorderTracks(study.id, [liver.id], "end");
      const undoing = store.getState().undo();
      // Time for the server to answer the Undo, if it was sent.
      await new Promise<void>((resolve) => {
        setTimeout(resolve);
      });
      answerMove();
      await Promise.all([moving, undoing]);
      expect(shown()).toContain("Kidney peaks");
    });

    it("saves a whole order, after which come tracks another tab added, and Undo brings the old one back", async () => {
      const { store, shown } = await open();
      const added = track("c94fae7d-4c9d-4baf-9f99-6c7d8e9fa0b1", "Spleen");
      server.setCollections([{ ...four, tracks: [...four.tracks, added] }]);
      await store.getState().saveOrder(study.id, [heart.id, kidney.id, liver.id, lung.id]);
      expect(shown()).toEqual([
        "Heart DNase",
        "Kidney peaks",
        "Liver enhancers",
        "Lung ATAC",
        "Spleen",
      ]);
      expect(store.getState().notice?.message).toBe("Saved the order of Liver study");
      await store.getState().undo();
      expect(shown()).toEqual([...start, "Spleen"]);
    });

    it("sends nothing for a move that changes nothing", async () => {
      const { store } = await open();
      await store.getState().reorderTracks(study.id, [kidney.id], { before: heart.id });
      expect(server.reorderRequests).toEqual([]);
      expect(store.getState().notice).toBeUndefined();
    });
  });

  describe("edits", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const recolored =
      (color: string) =>
      (entry: TrackEntry): TrackEntry => ({ ...entry, base: { ...entry.base, color } });
    const renamed =
      (title: string) =>
      (entry: TrackEntry): TrackEntry => ({ ...entry, base: { ...entry.base, title } });
    const colors = (collection: Collection | undefined) =>
      collection?.tracks.map(({ entry }) => entry.base.color);
    const loadedStore = async () => {
      const store = storeFor();
      await store.getState().load();
      return store;
    };
    const pause = () => vi.advanceTimersByTimeAsync(400);

    it("shows edits at once and saves them together once they pause, which one Undo takes back", async () => {
      const store = await loadedStore();
      const { editTracks } = store.getState();
      editTracks(study.id, [liver.id, kidney.id], recolored("#cc0000"));
      await vi.advanceTimersByTimeAsync(399);
      editTracks(study.id, [liver.id], renamed("Liver DNase"));
      editTracks(study.id, [liver.id, kidney.id], recolored("#00cc00"));
      expect(colors(store.getState().collections[0])).toEqual(["#00cc00", "#00cc00"]);
      expect(store.getState().edits).toEqual({
        [liver.id]: { state: "saving" },
        [kidney.id]: { state: "saving" },
      });
      await vi.advanceTimersByTimeAsync(399);
      expect(server.editRequests).toEqual([]);

      await vi.advanceTimersByTimeAsync(1);
      expect(server.editRequests).toEqual([
        [
          { trackId: liver.id, change: { base: { title: "Liver DNase", color: "#00cc00" } } },
          { trackId: kidney.id, change: { base: { color: "#00cc00" } } },
        ],
      ]);
      expect(store.getState().edits).toEqual({});
      expect(store.getState().notice).toMatchObject({ message: "Saved 2 tracks", undoable: true });

      // Undo leaves alone what an agent changed since.
      server.setCollections([
        {
          ...store.getState().collections[0],
          tracks: store.getState().collections[0].tracks.map((track) => ({
            ...track,
            entry: { ...track.entry, base: { ...track.entry.base, height: 99 } },
          })),
        },
      ]);
      await store.getState().undo();
      expect(store.getState().collections[0].tracks.map(({ entry }) => entry.base)).toEqual([
        { ...liver.entry.base, height: 99 },
        { ...kidney.entry.base, height: 99 },
      ]);
    });

    it("saves nothing when tracks are edited back before the pause", async () => {
      const store = await loadedStore();
      store.getState().editTracks(study.id, [liver.id], recolored("#cc0000"));
      store.getState().editTracks(study.id, [liver.id], recolored(liver.entry.base.color));
      await pause();
      expect(server.editRequests).toEqual([]);
      expect(store.getState().edits).toEqual({});
      expect(store.getState().notice).toBeUndefined();
    });

    it("keeps a refused edit on its track to retry or revert", async () => {
      const store = await loadedStore();
      server.refuseEdits(409, "Your collections are full.");
      store.getState().editTracks(study.id, [liver.id, kidney.id], recolored("#cc0000"));
      await pause();
      const failed = { state: "failed", message: "Your collections are full." };
      expect(store.getState().edits).toEqual({ [liver.id]: failed, [kidney.id]: failed });
      expect(store.getState().notice).toMatchObject({ message: failed.message, severity: "error" });
      // A refresh, as after the failure, keeps showing it.
      await store.getState().load();
      expect(colors(store.getState().collections[0])).toEqual(["#cc0000", "#cc0000"]);

      store.getState().revertEdits([kidney.id]);
      expect(colors(store.getState().collections[0])).toEqual(["#cc0000", "#2266aa"]);
      await store.getState().retryEdits([liver.id]);
      expect(store.getState().edits).toEqual({});
      expect(colors(store.getState().collections[0])).toEqual(["#cc0000", "#2266aa"]);
      expect(server.editRequests.map((edits) => edits.length)).toEqual([2, 1]);
    });

    it("refuses only the tracks over the limit on one track, saving the others", async () => {
      const store = await loadedStore();
      store.getState().editTracks(study.id, [liver.id, kidney.id], (entry, id) => ({
        ...entry,
        metadata: { Notes: id === liver.id ? "x".repeat(maxTrackMetadataBytes) : "short" },
      }));
      await pause();
      expect(server.editRequests).toEqual([
        [{ trackId: kidney.id, change: { metadata: { set: { Notes: "short" } } } }],
      ]);
      expect(store.getState().edits).toEqual({
        [liver.id]: { state: "failed", message: expect.stringContaining("metadata is limited") },
      });
    });

    it("keeps an edit made while another saves, and saves it next", async () => {
      const store = await loadedStore();
      const release = server.holdEdits();
      store.getState().editTracks(study.id, [liver.id], recolored("#cc0000"));
      await pause();
      // Back to the color before the save, which still has to be saved over it.
      store.getState().editTracks(study.id, [liver.id], recolored(liver.entry.base.color));
      await pause();
      expect(server.editRequests).toHaveLength(1);
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(server.editRequests).toHaveLength(2);
      expect(colors(store.getState().collections[0])).toEqual(["#2266aa", "#2266aa"]);
      expect(store.getState().edits).toEqual({});
      await store.getState().load();
      expect(colors(store.getState().collections[0])).toEqual(["#2266aa", "#2266aa"]);
    });

    it("keeps an edit made while another saved when Undo takes back only the saved one", async () => {
      const store = await loadedStore();
      const release = server.holdEdits();
      store.getState().editTracks(study.id, [liver.id], renamed("Liver DNase"));
      await pause();
      store.getState().editTracks(study.id, [liver.id], recolored("#cc0000"));
      release();
      await vi.advanceTimersByTimeAsync(0);
      expect(store.getState().notice).toMatchObject({ message: "Saved Liver DNase" });

      await store.getState().undo();
      const undone = { ...liver.entry.base, color: "#cc0000" };
      expect(store.getState().collections[0].tracks[0].entry.base).toEqual(undone);
      await pause();
      await store.getState().load();
      expect(store.getState().collections[0].tracks[0].entry.base).toEqual(undone);
      expect(store.getState().edits).toEqual({});
    });

    it("saves an edit after an Undo on its way, so the older answer never shows over it", async () => {
      const store = await loadedStore();
      store.getState().editTracks(study.id, [liver.id], renamed("Liver DNase"));
      await pause();
      const release = server.holdEdits();
      const undoing = store.getState().undo();
      store.getState().editTracks(study.id, [liver.id], recolored("#cc0000"));
      await pause();
      release();
      await undoing;
      await vi.advanceTimersByTimeAsync(0);
      expect(store.getState().edits).toEqual({});
      expect(store.getState().collections[0].tracks[0].entry.base).toEqual({
        ...liver.entry.base,
        color: "#cc0000",
      });
    });

    it("saves an edit just made before removing its track, so restoring brings it back", async () => {
      const store = await loadedStore();
      store.getState().editTracks(study.id, [liver.id], renamed("Liver DNase"));
      await store.getState().removeTracks(study.id, [liver.id]);
      expect(store.getState().notice?.message).toBe("Removed Liver DNase from Liver study");
      await store.getState().undo();
      expect(titles(store.getState().collections[0])).toEqual(["Liver DNase", "Kidney peaks"]);
    });

    it("saves an edit just made before deleting its collection, so restoring brings it back", async () => {
      const store = await loadedStore();
      store.getState().editTracks(study.id, [liver.id], renamed("Liver DNase"));
      await store.getState().deleteCollection(study.id);
      await store.getState().undo();
      expect(titles(store.getState().collections[0])).toEqual(["Liver DNase", "Kidney peaks"]);
      expect(store.getState().edits).toEqual({});
    });

    it.each([
      [
        "track is removed",
        (store: CollectionsStore) => store.getState().removeTracks(study.id, [liver.id]),
      ],
      [
        "collection is deleted",
        (store: CollectionsStore) => store.getState().deleteCollection(study.id),
      ],
    ])("puts a refused edit back when its %s and Undo restores it", async (_, remove) => {
      const store = await loadedStore();
      server.refuseEdits(409, "Your collections are full.");
      // Refused as the deletion saves it.
      store.getState().editTracks(study.id, [liver.id], renamed("Liver DNase"));
      await remove(store);
      expect(store.getState().edits).toEqual({});

      await store.getState().undo();
      expect(titles(store.getState().collections[0])).toEqual(["Liver DNase", "Kidney peaks"]);
      expect(store.getState().edits).toEqual({
        [liver.id]: { state: "failed", message: "Your collections are full." },
      });
      await store.getState().retryEdits([liver.id]);
      expect(store.getState().edits).toEqual({});
      expect(titles(store.getState().collections[0])).toEqual(["Liver DNase", "Kidney peaks"]);
    });

    it("copies and moves no tracks while one has an edit that can't be saved", async () => {
      const other = { ...study, id: crypto.randomUUID(), name: "Heart study", tracks: [heart] };
      server.setCollections([study, other]);
      const store = await loadedStore();
      const { editTracks, copyTracks, moveTracks, revertEdits } = store.getState();
      const both = [liver.id, kidney.id];
      const shown = () => store.getState().collections.map(titles);
      server.refuseEdits(409, "Your collections are full.");
      editTracks(study.id, both, (entry, id) =>
        id === liver.id ? renamed("Liver DNase")(entry) : recolored("#cc0000")(entry),
      );

      // Refused as the move saves it, with nothing moved and the edits still there.
      await moveTracks(study.id, other.id, both);
      expect(store.getState().notice).toMatchObject({
        message:
          "2 tracks have changes that aren’t saved, so nothing was moved. Try again or revert them first.",
        severity: "error",
      });
      revertEdits([kidney.id]);
      await copyTracks(study.id, other.id, both);
      expect(store.getState().notice).toMatchObject({
        message:
          "Liver DNase has a change that isn’t saved, so nothing was copied. Try again or revert it first.",
        severity: "error",
      });
      expect(shown()).toEqual([["Liver DNase", "Kidney peaks"], ["Heart DNase"]]);
      expect(store.getState().edits).toMatchObject({ [liver.id]: { state: "failed" } });

      // Another track's refused edit holds nothing back, and a move saves an edit that's waiting.
      editTracks(study.id, [kidney.id], renamed("Kidney ATAC"));
      await moveTracks(study.id, other.id, [kidney.id]);
      expect(store.getState().notice?.message).toBe("Moved Kidney ATAC to Heart study");
      expect(shown()).toEqual([["Liver DNase"], ["Heart DNase", "Kidney ATAC"]]);
      revertEdits([liver.id]);
      await copyTracks(study.id, other.id, [liver.id]);
      expect(shown()).toEqual([
        ["Liver enhancers"],
        ["Heart DNase", "Kidney ATAC", "Liver enhancers"],
      ]);
    });

    it("drops the edit of a track another tab removed", async () => {
      const store = await loadedStore();
      server.refuseEdits(404, "Track is not in Liver study");
      server.setCollections([{ ...study, tracks: [kidney] }]);
      store.getState().editTracks(study.id, [liver.id], recolored("#cc0000"));
      await pause();
      await vi.advanceTimersByTimeAsync(0);
      expect(titles(store.getState().collections[0])).toEqual(["Kidney peaks"]);
      expect(store.getState().edits).toEqual({});
    });
  });
});
