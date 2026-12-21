import { createStore } from "zustand/vanilla";
import { CollectionsRequestError, type CollectionsClient } from "./client";
import { readLibraryCollection, type LibraryTrack } from "./library";
import type { LibrarySearch } from "./librarySearch";
import type { Collection, CollectionTrack, NewTrack, TrackEntry } from "./schema";

/** A message about what an operation did or why it failed, which some operations can undo. */
export type Notice = {
  /** Names this notice, so a new one replaces it even with the same message. */
  key: string;
  message: string;
  severity: "info" | "error";
  /** Whether `undo` can take the operation back. */
  undoable: boolean;
  /** Where the notice offers to go, such as the browser, to see what was done. */
  link?: { label: string; href: string };
};

/** What `announce` offers with its message. */
export type AnnounceOptions = {
  severity?: Notice["severity"];
  /** Takes back what was done, offered as Undo, returning what to report once it has. */
  undo?: () => string;
  link?: Notice["link"];
};

/** How loading a Library collection's tracks went. */
export type LibraryLoad =
  | { status: "loading" }
  | {
      status: "ready";
      tracks: readonly LibraryTrack[];
      /** The metadata fields that group the tracks when the collection opens, outermost first. */
      grouping: readonly string[];
    }
  | { status: "failed" };

export type CollectionsState = {
  /** Whether the user's collections can be shown. */
  status: "idle" | "loading" | "ready" | "unavailable" | "signed-out";
  assembly: string;
  /**
   * The user's collections for the assembly, oldest first but the default collection last,
   * without what deletions take away while they can be undone or are being sent.
   */
  collections: readonly Collection[];
  notice: Notice | undefined;
  /**
   * The tracks of the assembly's Library collections asked for so far, by collection ID. Library
   * files are large, so each loads only when a view needs its tracks.
   */
  library: Readonly<Record<string, LibraryLoad>>;
  /** List the user's collections, once. Later calls refresh them. */
  load(): Promise<void>;
  /**
   * Load the tracks of Library collections. Each loads once; one that failed loads again.
   * Resolves their tracks in order, or undefined when any of them couldn't load.
   */
  loadLibrary(ids: readonly string[]): Promise<LibraryTrack[] | undefined>;
  /**
   * What a search finds in the Library's collections, looked through on the server, as the big
   * ones are too large to load. Rejects when the search fails or `signal` aborts it.
   */
  searchLibrary(query: string, signal?: AbortSignal): Promise<LibrarySearch>;
  /** Create a collection, with tracks when given, resolving it once saved. */
  createCollection(name: string, tracks?: NewTrack[]): Promise<Collection | undefined>;
  renameCollection(id: string, name: string): Promise<boolean>;
  /** Take a collection away at once; it is deleted once its notice ends without Undo. */
  deleteCollection(id: string): Promise<void>;
  /**
   * Add tracks to the end of a collection, or of the default collection when none is named,
   * resolving whether they were saved.
   */
  addTracks(collectionId: string | undefined, tracks: NewTrack[]): Promise<boolean>;
  /** Replace a track's entry, resolving whether it was saved. */
  editTrack(collectionId: string, trackId: string, entry: TrackEntry): Promise<boolean>;
  /** Take tracks out of a collection at once; they are deleted once the notice ends without Undo. */
  removeTracks(collectionId: string, trackIds: string[]): Promise<void>;
  /** Copy tracks to the end of a collection, which may be the same one. */
  copyTracks(from: string, to: string, trackIds: string[]): Promise<void>;
  /** Move tracks to the end of another collection. */
  moveTracks(from: string, to: string, trackIds: string[]): Promise<void>;
  /**
   * Report something done with collection tracks outside the collections, such as adding them
   * to a session, in the same notice, so two messages never stack. Like an operation's report,
   * it replaces the notice and first confirms a deletion the notice offered to undo.
   */
  announce(message: string, options?: AnnounceOptions): Promise<void>;
  /** Take back what the notice reports. */
  undo(): Promise<void>;
  /**
   * End the notice, which confirms a deletion it offered to undo. With `keepalive`, the deletion
   * outlives a closing page.
   */
  dismiss(options?: { keepalive?: boolean }): Promise<void>;
};

export type CollectionsStoreOptions = { client: CollectionsClient; assembly: string };

type Pending =
  | { kind: "collection"; id: string }
  | { kind: "tracks"; collectionId: string; ids: string[] };

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * The user's collections for one assembly, shared by every view in the tab, and the operations
 * on them. Operations report what they did, or why they failed, in `notice` rather than
 * rejecting. Deletions wait for their notice to end, so Undo needs no server copy; they are
 * confirmed before the next operation and when `dismiss` runs, as when the page is hidden.
 */
export function createCollectionsStore({ client, assembly }: CollectionsStoreOptions) {
  let collections: readonly Collection[] = [];
  /** The deletion its notice still offers to undo. */
  let pending: Pending | undefined;
  /** Deletions sent or waiting their turn, hidden until the server answers. */
  const sending = new Set<Pending>();
  /** The last deletion sent. Each waits for the one before, so they reach the server in order. */
  let sent: Promise<void> = Promise.resolve();
  /** Takes back what the notice reports, resolving what to report then, or "Restored". */
  let undoNotice: (() => Promise<string | void>) | undefined;
  let loaded = false;
  /** Whether a list has been shown, which a later failed list keeps. */
  let shown = false;
  /** The list on its way, which every refresh asked for meanwhile waits for. */
  let listing: Promise<void> | undefined;
  /** Whether a refresh was asked for after `listing` was sent, so it must list again. */
  let relist = false;
  /** Counts the changes this tab has applied, so a refresh can tell that one overtook it. */
  let changes = 0;
  const libraryLoads = new Map<string, Promise<readonly LibraryTrack[] | undefined>>();

  return createStore<CollectionsState>()((set) => {
    /** Publish the collections, without what deletions take away. */
    function show(next: readonly Collection[] = collections) {
      collections = next;
      const hidden = [...sending, ...(pending ? [pending] : [])];
      const deleted = new Set(
        hidden.flatMap((each) => (each.kind === "collection" ? each.id : [])),
      );
      set({
        collections: collections
          .flatMap((collection) => {
            if (deleted.has(collection.id)) return [];
            const gone = new Set(
              hidden.flatMap((each) =>
                each.kind === "tracks" && each.collectionId === collection.id ? each.ids : [],
              ),
            );
            if (gone.size === 0) return [collection];
            return [{ ...collection, tracks: collection.tracks.filter(({ id }) => !gone.has(id)) }];
          })
          // The default collection is where saved tracks land, so it stays at the end of the
          // list rather than among the collections the user made.
          .toSorted((a, b) => Number(a.isDefault) - Number(b.isDefault)),
      });
    }

    /** Show a collection as the server returned it, adding it if it is new. */
    function replace(...changed: Collection[]) {
      const byId = new Map(changed.map((collection) => [collection.id, collection]));
      const kept = collections.map((current) => byId.get(current.id) ?? current);
      const added = changed.filter(({ id }) => !collections.some((current) => current.id === id));
      changes++;
      show([...kept, ...added]);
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
      // Sends the waiting deletion before this one takes its place, so neither is lost.
      const earlier = confirmPending();
      pending = deleting;
      show();
      post(message, async () => {
        pending = undefined;
        show();
      });
      await earlier;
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

    /**
     * List the collections and show them. One list is on its way at a time; asked for while one
     * is, as when an agent makes several changes in a row, it lists once more after, so an older
     * list never shows over a newer one. Once collections are shown, a failed list keeps them,
     * unless the user has signed out.
     */
    function refresh(): Promise<void> {
      if (listing) {
        relist = true;
        return listing;
      }
      listing = (async () => {
        try {
          // A list asked for before a change reached the server lacks it, and can arrive after
          // the change's own answer. Ask again rather than show it over the newer collections.
          let before: number;
          let listed: readonly Collection[];
          do {
            relist = false;
            before = changes;
            ({ collections: listed } = await client.list(assembly));
          } while (relist || before !== changes);
          show(listed);
          shown = true;
          set({ status: "ready" });
        } catch (error) {
          const signedOut =
            error instanceof CollectionsRequestError && error.code === "UNAUTHENTICATED";
          if (signedOut) set({ status: "signed-out" });
          else if (!shown) set({ status: "unavailable" });
        } finally {
          listing = undefined;
        }
      })();
      return listing;
    }

    /**
     * Delete what is waiting, once, after the deletions sent before it. Resolves when the server
     * answers. With `keepalive`, as when the page is closing, it is sent at once instead, as a
     * closing page can't wait for the deletions before it.
     */
    function confirmPending({ keepalive = false } = {}): Promise<void> {
      const deleting = pending;
      if (!deleting) return Promise.resolve();
      pending = undefined;
      undoNotice = undefined;
      sending.add(deleting);
      if (keepalive) return send(deleting, true);
      sent = sent.then(() => send(deleting, false));
      return sent;
    }

    /** Delete tracks or a collection on the server, then stop hiding them. Never rejects. */
    async function send(deleting: Pending, keepalive: boolean) {
      try {
        if (deleting.kind === "collection") {
          await client.remove(deleting.id, { keepalive });
          collections = collections.filter(({ id }) => id !== deleting.id);
        } else {
          const { removed } = await client.removeTracks(deleting.collectionId, deleting.ids, {
            keepalive,
          });
          // Only the tracks this request removed, so an answer that arrives after a later
          // deletion's, as one sent while the page is hidden can, never brings those back.
          const gone = new Set(removed);
          collections = collections.map((each) =>
            each.id === deleting.collectionId
              ? { ...each, tracks: each.tracks.filter(({ id }) => !gone.has(id)) }
              : each,
          );
        }
        changes++;
      } catch (error) {
        fail(error, "Deleting");
      } finally {
        sending.delete(deleting);
        show();
      }
    }

    /** Load one Library collection's tracks, or join the load under way or done. */
    function loadLibraryCollection(id: string) {
      const started = libraryLoads.get(id);
      if (started) return started;
      const settle = (load: LibraryLoad) =>
        set((state) => ({ library: { ...state.library, [id]: load } }));
      settle({ status: "loading" });
      const loading = readLibraryCollection(id).then(
        ({ tracks, grouping }) => {
          settle({ status: "ready", tracks, grouping });
          return tracks;
        },
        () => {
          // Forgotten, so the next request tries again.
          libraryLoads.delete(id);
          settle({ status: "failed" });
          return undefined;
        },
      );
      libraryLoads.set(id, loading);
      return loading;
    }

    const collection = (id: string) => collections.find((each) => each.id === id);
    const collectionName = (id: string) => collection(id)?.name ?? "the collection";
    const findTrack = (collectionId: string, trackId: string): CollectionTrack | undefined =>
      collection(collectionId)?.tracks.find(({ id }) => id === trackId);

    /** "Liver enhancers" for one track, "2 tracks" for more. */
    function tracksLabel(tracks: readonly { entry: TrackEntry }[]) {
      return tracks.length === 1 ? tracks[0].entry.base.title : count(tracks.length, "track");
    }
    const labelOf = (collectionId: string, trackIds: readonly string[]) =>
      tracksLabel(trackIds.flatMap((id) => findTrack(collectionId, id) ?? []));

    return {
      status: "idle",
      assembly,
      collections: [],
      notice: undefined,
      library: {},

      async load() {
        if (!loaded) {
          loaded = true;
          set({ status: "loading" });
        }
        await refresh();
      },

      async loadLibrary(ids) {
        const loads = await Promise.all(ids.map(loadLibraryCollection));
        if (loads.some((tracks) => tracks === undefined)) return undefined;
        return loads.flatMap((tracks) => tracks ?? []);
      },

      searchLibrary(query, signal) {
        return client.searchLibrary(assembly, query, signal);
      },

      async createCollection(name, tracks) {
        try {
          const created = await client.create({ assembly, name, tracks });
          replace(created);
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
          replace(renamed);
          await notify(`Renamed collection to ${renamed.name}`);
          return true;
        } catch (error) {
          fail(error, "Renaming the collection");
          return false;
        }
      },

      deleteCollection: (id) =>
        deleteLater({ kind: "collection", id }, `Deleted ${collectionName(id)}`),

      async addTracks(collectionId, tracks) {
        try {
          const { collection: changed, added } = collectionId
            ? await client.addTracks(collectionId, tracks)
            : await client.saveTracks(assembly, tracks);
          replace(changed);
          await notify(`Added ${tracksLabel(tracks)} to ${changed.name}`, async () => {
            replace((await client.removeTracks(changed.id, added)).collection);
          });
          return true;
        } catch (error) {
          fail(error, "Adding the tracks");
          return false;
        }
      },

      async editTrack(collectionId, trackId, entry) {
        const before = findTrack(collectionId, trackId)?.entry;
        try {
          replace(await client.editTrack(collectionId, trackId, entry));
          await notify(
            `Saved ${entry.base.title}`,
            before && (async () => replace(await client.editTrack(collectionId, trackId, before))),
          );
          return true;
        } catch (error) {
          fail(error, "Saving the track");
          return false;
        }
      },

      removeTracks: (collectionId, trackIds) =>
        deleteLater(
          { kind: "tracks", collectionId, ids: trackIds },
          `Removed ${labelOf(collectionId, trackIds)} from ${collectionName(collectionId)}`,
        ),

      async copyTracks(from, to, trackIds) {
        const label = labelOf(from, trackIds);
        try {
          const { collection: target, added } = await client.copyTracks(from, to, trackIds);
          replace(target);
          await notify(`Copied ${label} to ${target.name}`, async () => {
            replace((await client.removeTracks(to, added)).collection);
          });
        } catch (error) {
          fail(error, "Copying the tracks");
        }
      },

      async moveTracks(from, to, trackIds) {
        const label = labelOf(from, trackIds);
        try {
          const moved = await client.moveTracks(from, to, trackIds);
          replace(moved.from, moved.to);
          await notify(`Moved ${label} to ${moved.to.name}`, async () => {
            const back = await client.moveTracks(to, from, moved.moved);
            replace(back.from, back.to);
          });
        } catch (error) {
          fail(error, "Moving the tracks");
        }
      },

      async announce(message, { severity = "info", undo, link } = {}) {
        await confirmPending();
        undoNotice = undo && (async () => undo());
        set({
          notice: {
            key: crypto.randomUUID(),
            message,
            severity,
            undoable: !!undo,
            ...(link && { link }),
          },
        });
      },

      async undo() {
        const run = undoNotice;
        undoNotice = undefined;
        set({ notice: undefined });
        if (!run) return;
        try {
          const message = (await run()) ?? "Restored";
          set({
            notice: {
              key: crypto.randomUUID(),
              message,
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
}

export type CollectionsStore = ReturnType<typeof createCollectionsStore>;
