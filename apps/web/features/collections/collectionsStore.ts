import { createStore } from "zustand/vanilla";
import type { SessionStores } from "../browser/regions/regionGroups";
import { CollectionsRequestError, type CollectionsClient } from "./client";
import { findLibraryTrack, isLibraryTrackId } from "./library";
import type { Collection, CollectionsOverview, SavedTrack, TrackEntry } from "./schema";
import { planTrackAdditions, type LoadableTrack, type OnExisting } from "./sessionTracks";

/** A message about what an operation did or why it failed, which some operations can undo. */
export type Notice = {
  /** Names this notice, so a new one replaces it even with the same message. */
  key: string;
  message: string;
  severity: "info" | "error";
  /** Whether `undo` can take the operation back. */
  undoable: boolean;
};

/** The session open in this tab, whose tracks an addition changes in place. */
export type OpenSession = { id: string; name: string; stores: SessionStores };

export type CollectionsState = {
  /** Whether the user's tracks and collections can be shown. The Library always can. */
  status: "idle" | "loading" | "ready" | "unavailable" | "signed-out";
  assembly: string;
  /** The user's saved tracks, oldest first, without any whose deletion can still be undone. */
  tracks: readonly SavedTrack[];
  /** The user's collections, oldest first, without any whose deletion can still be undone. */
  collections: readonly Collection[];
  notice: Notice | undefined;
  /** List the user's tracks and collections, once. Later calls refresh them. */
  load(): Promise<void>;
  /** Save complete entries as the user's tracks, in a collection when named. */
  saveTracks(entries: TrackEntry[], collectionId?: string): Promise<boolean>;
  /** Create a collection, with tracks when given, resolving it once saved. */
  createCollection(name: string, trackIds?: string[]): Promise<Collection | undefined>;
  renameCollection(id: string, name: string): Promise<boolean>;
  /** Take a collection away at once; it is deleted once its notice ends without Undo. */
  deleteCollection(id: string): Promise<void>;
  /**
   * Take saved tracks away at once; they are deleted, from every collection and session, once
   * the notice ends without Undo.
   */
  deleteTracks(ids: string[]): Promise<void>;
  addToCollection(id: string, trackIds: string[]): Promise<void>;
  removeFromCollection(id: string, trackIds: string[]): Promise<void>;
  moveToCollection(from: string, to: string, trackIds: string[]): Promise<void>;
  /**
   * Add tracks to a saved session: the open one changes in this tab, where it saves as edits do;
   * another changes on the server. Tracks it has are skipped, or reset to their entries.
   */
  addToSession(
    session: { id: string; name: string },
    trackIds: string[],
    onExisting?: OnExisting,
  ): Promise<void>;
  /** Create a session with the tracks, and open it. */
  startSession(name: string, trackIds: string[]): Promise<void>;
  /** Take back what the notice reports. */
  undo(): Promise<void>;
  /**
   * End the notice, which confirms a deletion it offered to undo. With `keepalive`, the deletion
   * outlives a closing page.
   */
  dismiss(options?: { keepalive?: boolean }): Promise<void>;
};

export type CollectionsStoreOptions = {
  client: CollectionsClient;
  assembly: string;
  openSession(): OpenSession | undefined;
  /** Create a session for the assembly and open it, resolving its ID once open. */
  createSession(name: string): Promise<string | undefined>;
};

type Pending = { kind: "collection"; id: string } | { kind: "tracks"; ids: string[] };

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * The user's saved tracks and collections for one assembly, shared by every view in the tab,
 * and the operations on them. Operations report what they did, or why they failed, in `notice`
 * rather than rejecting. Deletions wait for their notice to end, so Undo needs no server copy;
 * they are confirmed before the next deletion and when the page is hidden.
 */
export function createCollectionsStore({
  client,
  assembly,
  openSession,
  createSession,
}: CollectionsStoreOptions) {
  let overview: CollectionsOverview = { tracks: [], collections: [] };
  let pending: Pending | undefined;
  let undoNotice: (() => Promise<void>) | undefined;
  let loaded = false;

  const store = createStore<CollectionsState>()((set) => {
    /** Publish the overview, without what a pending deletion takes away. */
    function show(next: CollectionsOverview = overview) {
      overview = next;
      const hiddenTracks = new Set(pending?.kind === "tracks" ? pending.ids : []);
      const hiddenCollection = pending?.kind === "collection" ? pending.id : undefined;
      set({
        tracks: overview.tracks.filter(({ id }) => !hiddenTracks.has(id)),
        collections: overview.collections
          .filter(({ id }) => id !== hiddenCollection)
          .map((collection) =>
            hiddenTracks.size === 0
              ? collection
              : {
                  ...collection,
                  trackIds: collection.trackIds.filter((id) => !hiddenTracks.has(id)),
                },
          ),
      });
    }

    function replaceCollection(collection: Collection) {
      show({
        ...overview,
        collections: overview.collections.map((current) =>
          current.id === collection.id ? collection : current,
        ),
      });
    }

    /** Report what was done, replacing the notice, after confirming a waiting deletion. */
    async function notify(message: string, undo?: () => Promise<void>) {
      await confirmPending();
      post(message, undo);
    }

    function post(message: string, undo?: () => Promise<void>) {
      undoNotice = undo;
      set({
        notice: { key: crypto.randomUUID(), message, severity: "info", undoable: !!undo },
      });
    }

    /** Take tracks or a collection away now, and delete them once the notice ends without Undo. */
    async function deleteLater(deleting: Pending, message: string) {
      await confirmPending();
      pending = deleting;
      show();
      post(message, async () => {
        pending = undefined;
        show();
      });
    }

    function fail(error: unknown, action: string) {
      const message =
        error instanceof CollectionsRequestError
          ? error.message
          : `${action} failed: ${String(error)}`;
      undoNotice = undefined;
      set({ notice: { key: crypto.randomUUID(), message, severity: "error", undoable: false } });
      // What the server has may differ from what this tab showed.
      // oxlint-disable-next-line typescript/no-floating-promises -- `refresh` reports failures in `status` and always resolves.
      void refresh();
    }

    async function refresh() {
      try {
        show(await client.list(assembly));
        set({ status: "ready" });
      } catch (error) {
        const signedOut =
          error instanceof CollectionsRequestError && error.code === "UNAUTHENTICATED";
        set({ status: signedOut ? "signed-out" : "unavailable" });
      }
    }

    /** Delete what is waiting, once. Resolves when the server answers. */
    async function confirmPending({ keepalive = false } = {}) {
      const deleting = pending;
      if (!deleting) return;
      pending = undefined;
      undoNotice = undefined;
      try {
        if (deleting.kind === "collection") {
          await client.remove(deleting.id, { keepalive });
          show({
            ...overview,
            collections: overview.collections.filter(({ id }) => id !== deleting.id),
          });
        } else {
          const { ids } = await client.deleteTracks(deleting.ids, { keepalive });
          const gone = new Set(ids);
          show({
            tracks: overview.tracks.filter(({ id }) => !gone.has(id)),
            collections: overview.collections.map((collection) => ({
              ...collection,
              trackIds: collection.trackIds.filter((id) => !gone.has(id)),
            })),
          });
        }
      } catch (error) {
        show();
        fail(error, "Deleting");
      }
    }

    function title(id: string) {
      const entry = isLibraryTrackId(id)
        ? findLibraryTrack(id)?.entry
        : overview.tracks.find((track) => track.id === id)?.entry;
      return entry?.base.title ?? id;
    }

    function collectionName(id: string) {
      return (
        overview.collections.find((collection) => collection.id === id)?.name ?? "the collection"
      );
    }

    /** "Liver enhancers" for one track, "2 tracks" for more. */
    const tracksLabel = (ids: readonly string[]) =>
      ids.length === 1 ? title(ids[0]) : count(ids.length, "track");

    function loadable(id: string): LoadableTrack | undefined {
      if (isLibraryTrackId(id)) {
        const track = findLibraryTrack(id);
        return track && track.assembly === assembly
          ? { id, entry: track.entry, library: true }
          : undefined;
      }
      const track = overview.tracks.find((saved) => saved.id === id);
      return track && { id, entry: track.entry, library: false };
    }

    /** Add to the session open in this tab, which saves the change as it saves edits. */
    function addToOpenSession(open: OpenSession, trackIds: string[], onExisting: OnExisting) {
      const tracks = trackIds.map(loadable);
      const missing = trackIds.find((_, index) => !tracks[index]);
      if (missing)
        return { ok: false as const, error: `${title(missing)} can't be added to this session.` };
      const { tracks: current, setTracks } = open.stores.useTrackStore.getState();
      const planned = planTrackAdditions(current, tracks as LoadableTrack[], onExisting);
      if (!planned.ok) return planned;
      const { tracks: next, added, skipped, replaced } = planned;
      const applied = setTracks(next);
      if (!applied.ok) return { ok: false as const, error: applied.error };
      return { ok: true as const, added, skipped, replaced };
    }

    function sessionMessage(
      name: string,
      { added, skipped, replaced }: { added: string[]; skipped: string[]; replaced: string[] },
    ) {
      if (added.length === 0 && replaced.length === 0)
        return skipped.length === 1
          ? `${title(skipped[0])} is already in ${name}`
          : `Those tracks are already in ${name}`;
      const parts = [
        added.length > 0 && `Added ${tracksLabel(added)} to ${name}`,
        replaced.length > 0 && `Reset ${tracksLabel(replaced)} in ${name}`,
        skipped.length > 0 && `${count(skipped.length, "track")} already there`,
      ].filter(Boolean);
      return parts.join(". ");
    }

    return {
      status: "idle",
      assembly,
      tracks: [],
      collections: [],
      notice: undefined,

      async load() {
        if (!loaded) {
          loaded = true;
          set({ status: "loading" });
        }
        await refresh();
      },

      async saveTracks(entries, collectionId) {
        try {
          const saved = await client.saveTracks({ assembly, entries, collectionId });
          show({ ...overview, tracks: [...overview.tracks, ...saved] });
          if (collectionId) await refresh();
          await notify(
            `Added ${saved.length === 1 ? saved[0].entry.base.title : count(saved.length, "track")} to ${
              collectionId ? collectionName(collectionId) : "My tracks"
            }`,
          );
          return true;
        } catch (error) {
          fail(error, "Saving the tracks");
          return false;
        }
      },

      async createCollection(name, trackIds) {
        try {
          const created = await client.create({ assembly, name, trackIds });
          show({ ...overview, collections: [...overview.collections, created] });
          await notify(`Created collection ${created.name}`);
          return created;
        } catch (error) {
          fail(error, "Creating the collection");
          return undefined;
        }
      },

      async renameCollection(id, name) {
        try {
          const renamed = await client.rename(id, name);
          replaceCollection(renamed);
          await notify(`Renamed collection to ${renamed.name}`);
          return true;
        } catch (error) {
          fail(error, "Renaming the collection");
          return false;
        }
      },

      deleteCollection: (id) =>
        deleteLater({ kind: "collection", id }, `Deleted ${collectionName(id)}`),

      deleteTracks: (ids) => deleteLater({ kind: "tracks", ids }, `Deleted ${tracksLabel(ids)}`),

      async addToCollection(id, trackIds) {
        try {
          const { collection, added, skipped } = await client.addTracks(id, trackIds);
          replaceCollection(collection);
          if (added.length === 0) {
            await notify(
              skipped.length === 1
                ? `${title(skipped[0])} is already in ${collection.name}`
                : `Those tracks are already in ${collection.name}`,
            );
            return;
          }
          await notify(`Added ${tracksLabel(added)} to ${collection.name}`, async () => {
            replaceCollection((await client.removeTracks(id, added)).collection);
          });
        } catch (error) {
          fail(error, "Adding to the collection");
        }
      },

      async removeFromCollection(id, trackIds) {
        try {
          const { collection, removed } = await client.removeTracks(id, trackIds);
          replaceCollection(collection);
          await notify(`Removed ${tracksLabel(removed)} from ${collection.name}`, async () => {
            replaceCollection((await client.addTracks(id, removed)).collection);
          });
        } catch (error) {
          fail(error, "Removing from the collection");
        }
      },

      async moveToCollection(from, to, trackIds) {
        try {
          const moved = await client.moveTracks(from, to, trackIds);
          replaceCollection(moved.from);
          replaceCollection(moved.to);
          await notify(`Moved ${tracksLabel(trackIds)} to ${moved.to.name}`, async () => {
            const back = await client.moveTracks(to, from, trackIds);
            replaceCollection(back.from);
            replaceCollection(back.to);
          });
        } catch (error) {
          fail(error, "Moving the tracks");
        }
      },

      async addToSession(session, trackIds, onExisting = "skip") {
        const open = openSession();
        if (open?.id === session.id) {
          const outcome = addToOpenSession(open, trackIds, onExisting);
          if (outcome.ok) await notify(sessionMessage(open.name, outcome));
          else fail(new CollectionsRequestError("INVALID_INPUT", outcome.error), "Adding");
          return;
        }
        try {
          const summary = await client.addToSession(session.id, trackIds, onExisting);
          await notify(sessionMessage(session.name, summary));
        } catch (error) {
          fail(error, "Adding to the session");
        }
      },

      async startSession(name, trackIds) {
        const id = await createSession(name);
        const open = openSession();
        if (!id || open?.id !== id) return;
        const outcome = addToOpenSession(open, trackIds, "skip");
        if (outcome.ok)
          await notify(`Created ${open.name} with ${count(outcome.added.length, "track")}`);
        else fail(new CollectionsRequestError("INVALID_INPUT", outcome.error), "Adding");
      },

      async undo() {
        const run = undoNotice;
        undoNotice = undefined;
        set({ notice: undefined });
        if (!run) return;
        try {
          await run();
          set({
            notice: {
              key: crypto.randomUUID(),
              message: "Restored",
              severity: "info",
              undoable: false,
            },
          });
        } catch (error) {
          fail(error, "Undo");
        }
      },

      async dismiss({ keepalive = false } = {}) {
        undoNotice = undefined;
        set({ notice: undefined });
        await confirmPending({ keepalive });
      },
    };
  });

  /**
   * Confirm a waiting deletion when the page is hidden or closes, so it is not lost. Returns a
   * function that stops listening and confirms it.
   */
  function start() {
    // The request must outlive a closing page.
    const confirm = () => {
      // oxlint-disable-next-line typescript/no-floating-promises -- Operations report failures in `notice` and always resolve.
      void store.getState().dismiss({ keepalive: true });
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") confirm();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", confirm);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", confirm);
      confirm();
    };
  }

  return { store, start };
}

export type CollectionsStore = ReturnType<typeof createCollectionsStore>["store"];
