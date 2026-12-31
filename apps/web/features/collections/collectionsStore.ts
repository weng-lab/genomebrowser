import { createStore } from "zustand/vanilla";
import { CollectionsRequestError, type CollectionsClient } from "./client";
import { readLibraryCollection, type LibraryTrack } from "./library";
import type { LibrarySearch } from "./librarySearch";
import {
  builtInLast,
  storedEntrySchema,
  type Collection,
  type CollectionTrack,
  type NewTrack,
  type TrackChange,
  type TrackEntry,
  type TrackPlace,
  type Trash,
} from "./schema";
import { applyTrackChange, mergeTrackChanges, trackChange } from "./trackChanges";
import { placeTracks } from "./trackOrder";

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

/** How loading Recently deleted went. */
export type TrashLoad =
  | { status: "idle" | "loading" | "failed" }
  | { status: "ready"; trash: Trash };

/** An edit the server doesn't have yet: on its way, or refused, with why. */
export type TrackEditStatus = { state: "saving" } | { state: "failed"; message: string };

/** Deleted collections and tracks, by ID. */
export type TrashItems = { collectionIds?: string[]; trackIds?: string[] };

export type CollectionsState = {
  /** Whether the user's collections can be shown. */
  status: "idle" | "loading" | "ready" | "unavailable" | "signed-out";
  assembly: string;
  /**
   * The user's collections for the assembly, oldest first but the built-in ones last, without what
   * a deletion on its way to the server takes away, and with every edit and change of order made,
   * saved or not.
   */
  collections: readonly Collection[];
  /** The tracks with an edit that isn't saved, by track ID. */
  edits: Readonly<Record<string, TrackEditStatus>>;
  notice: Notice | undefined;
  /**
   * The tracks of the assembly's Library collections asked for so far, by collection ID. Library
   * files are large, so each loads only when a view needs its tracks.
   */
  library: Readonly<Record<string, LibraryLoad>>;
  /** What the user deleted for the assembly, once a view asks for it with `loadTrash`. */
  trash: TrashLoad;
  /** A view can join a list already in flight. Explicit refreshes request a fresh list. */
  load(options?: { joinInFlight?: boolean }): Promise<void>;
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
  /** Move a collection to Recently deleted, which its notice's Undo takes back. */
  deleteCollection(id: string): Promise<void>;
  /** Add tracks to the end of a collection, resolving whether they were saved. */
  addTracks(collectionId: string, tracks: NewTrack[]): Promise<boolean>;
  /**
   * Add tracks to a collection in place of those it holds, which go to Recently deleted, resolving
   * whether they were saved. The notice's Undo takes the new ones out and brings the others back,
   * or does neither when they no longer fit.
   */
  replaceTracks(collectionId: string, tracks: NewTrack[]): Promise<boolean>;
  /**
   * Edit tracks of a collection, each from its entry as shown. They show the edit at once, and it
   * saves once edits pause, with what else was edited meanwhile. An edit the server refuses stays
   * on its track, in `edits`, until it's retried, reverted, or edited again.
   */
  editTracks(
    collectionId: string,
    trackIds: readonly string[],
    edit: (entry: TrackEntry, trackId: string) => TrackEntry,
  ): void;
  /** Save refused edits again. */
  retryEdits(trackIds: readonly string[]): Promise<void>;
  /** Drop refused edits, showing the tracks as they're saved. */
  revertEdits(trackIds: readonly string[]): void;
  /**
   * Put tracks together at a place in their collection's order. They show there at once, and go
   * back if it can't be saved. The notice's Undo brings back the order from before.
   */
  reorderTracks(collectionId: string, trackIds: readonly string[], to: TrackPlace): Promise<void>;
  /**
   * Make the order of `trackIds` the collection's, as `reorderTracks` does. Tracks it leaves out,
   * such as one another tab just added, stay after them.
   */
  saveOrder(collectionId: string, trackIds: readonly string[]): Promise<void>;
  /** Move tracks to Recently deleted, which the notice's Undo takes back. */
  removeTracks(collectionId: string, trackIds: string[]): Promise<void>;
  /**
   * Copy tracks to the end of a collection, which may be the same one. Neither this nor a move
   * does anything while one of the tracks has an edit that can't be saved.
   */
  copyTracks(from: string, to: string, trackIds: string[]): Promise<void>;
  /** Move tracks to the end of another collection. */
  moveTracks(from: string, to: string, trackIds: string[]): Promise<void>;
  /** List what the user deleted, or list it again. */
  loadTrash(): Promise<void>;
  /** Bring deleted collections and tracks back where they were. */
  restore(items: TrashItems): Promise<void>;
  /** Delete collections and tracks in Recently deleted for good. */
  deleteForever(items: TrashItems): Promise<void>;
  /** Delete everything in Recently deleted for good. */
  emptyTrash(): Promise<void>;
  /**
   * Report something done with collection tracks outside the collections, such as adding them
   * to a session, in the same notice, so two messages never stack. Like an operation's report,
   * it replaces the notice.
   */
  announce(message: string, options?: AnnounceOptions): Promise<void>;
  /** Take back what the notice reports. */
  undo(): Promise<void>;
  /** End the notice. */
  dismiss(): Promise<void>;
};

export type CollectionsStoreOptions = { client: CollectionsClient; assembly: string };

type Pending =
  | { kind: "collection"; id: string }
  | { kind: "tracks"; collectionId: string; ids: string[] };

type Edit = {
  collectionId: string;
  /** Everything edited on the track since it was last saved. */
  change: TrackChange;
  status: TrackEditStatus;
  /** Whether the change is still to be sent, rather than on its way or refused. */
  waiting: boolean;
};

/** Tracks given a place in their collection's order. */
type Reorder = { collectionId: string; trackIds: readonly string[]; to: TrackPlace };

/** How long edits pause before they're saved, so a drag or quick typing saves once. */
const saveDelayMs = 400;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/**
 * Why tracks weren't copied or moved: the server doesn't have what some of them show, so it would
 * be lost.
 */
export const unsavedMessage = (titles: readonly string[], action: "copied" | "moved") =>
  titles.length === 1
    ? `${titles[0]} has a change that isn’t saved, so nothing was ${action}. Try again or revert it first.`
    : `${titles.length} tracks have changes that aren’t saved, so nothing was ${action}. Try again or revert them first.`;

/**
 * The user's collections for one assembly, shared by every view in the tab, and the operations
 * on them. Operations report what they did, or why they failed, in `notice` rather than
 * rejecting. Deletions go to Recently deleted on the server at once, and Undo restores them.
 */
export function createCollectionsStore({ client, assembly }: CollectionsStoreOptions) {
  let collections: readonly Collection[] = [];
  /** Deletions on their way to the server, hidden until it answers. */
  const sending = new Set<Pending>();
  /** Edits not saved yet, by track ID, shown over what the server has. */
  const edits = new Map<string, Edit>();
  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Changes of order the server hasn't answered, oldest first, shown over what it has. */
  const reorders = new Set<Reorder>();
  /**
   * The save of edits or of an order on its way for each collection, its deletion or that of some
   * of its tracks, or the Undo of any of them. Those made meanwhile wait for it, so an older answer
   * never shows over a newer one, such as with a track removed since.
   */
  const saves = new Map<string, Promise<void>>();
  /** Takes back what the notice reports, resolving what to report then, or "Restored". */
  let undoNotice: (() => Promise<string | void>) | undefined;
  let loaded = false;
  /** Whether a list has been shown, which a later failed list keeps. */
  let shown = false;
  /** The list on its way, which every refresh asked for meanwhile waits for. */
  let listing: Promise<void> | undefined;
  /** Whether a refresh was asked for after `listing` was sent, so it must list again. */
  let relist = false;
  /** Recently deleted's list on its way, and whether to list it again after, as for `listing`. */
  let trashListing: Promise<void> | undefined;
  let relistTrash = false;
  /** Counts the changes this tab has applied, so a refresh can tell that one overtook it. */
  let changes = 0;
  const libraryLoads = new Map<string, Promise<readonly LibraryTrack[] | undefined>>();

  return createStore<CollectionsState>()((set, get) => {
    /** Publish the collections, without what deletions take away and with the edits made. */
    function show(next: readonly Collection[] = collections) {
      collections = next;
      // A track gone from its collection, as when another tab removed it, has nothing to edit.
      for (const [id, { collectionId }] of edits)
        if (!findTrack(collectionId, id)) edits.delete(id);
      const hidden = [...sending];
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
            const edited = collection.tracks.some(({ id }) => edits.has(id));
            const reordered = [...reorders].some((each) => each.collectionId === collection.id);
            if (gone.size === 0 && !edited && !reordered) return [collection];
            const tracks = (reordered ? inShownOrder(collection) : collection.tracks)
              .filter(({ id }) => !gone.has(id))
              .map(withEdit);
            return [{ ...collection, tracks }];
          })
          // Oldest first, as the server lists them, so a restored collection returns to its
          // place. The built-in collections are always there, so they stay at the end of the list
          // rather than among the collections the user made.
          .toSorted((a, b) => builtInLast(a, b) || a.createdAt.getTime() - b.createdAt.getTime()),
        edits: Object.fromEntries([...edits].map(([id, { status }]) => [id, status])),
      });
    }

    function withEdit(track: CollectionTrack): CollectionTrack {
      const edit = edits.get(track.id);
      return edit ? { ...track, entry: applyTrackChange(track.entry, edit.change) } : track;
    }

    /** A collection's tracks, in the order that changes on their way to the server give them. */
    function inShownOrder({ id, tracks }: Collection): CollectionTrack[] {
      let order = tracks.map((track) => track.id);
      for (const { collectionId, trackIds, to } of reorders)
        if (collectionId === id) order = placeTracks(order, trackIds, to) ?? order;
      const byId = new Map(tracks.map((track) => [track.id, track]));
      return order.map((trackId) => byId.get(trackId)!);
    }

    function scheduleSave(collectionId: string) {
      clearTimeout(saveTimers.get(collectionId));
      saveTimers.set(
        collectionId,
        setTimeout(() => void saveEdits(collectionId), saveDelayMs),
      );
    }

    /** Save a collection's waiting edits now, after any save on its way. Never rejects. */
    async function saveEdits(collectionId: string): Promise<void> {
      clearTimeout(saveTimers.get(collectionId));
      saveTimers.delete(collectionId);
      await inTurn(collectionId, () => sendEdits(collectionId));
    }

    /** Run one of a collection's `saves` once none is on its way. */
    async function inTurn<T>(collectionId: string, save: () => Promise<T>): Promise<T> {
      while (saves.has(collectionId)) await saves.get(collectionId);
      const saving = save().finally(() => saves.delete(collectionId));
      // One that fails says so to its caller, and holds back none of those waiting.
      saves.set(
        collectionId,
        saving.then(
          () => {},
          () => {},
        ),
      );
      return saving;
    }

    /**
     * Save the edits of tracks about to be copied or moved, as the server does either with what
     * it has. Returns whether it has them all, and reports it when it doesn't.
     */
    async function saveBefore(
      action: "copied" | "moved",
      collectionId: string,
      trackIds: readonly string[],
    ) {
      await saveEdits(collectionId);
      const titles = trackIds.flatMap((id) => {
        const track = edits.has(id) && findTrack(collectionId, id);
        return track ? [withEdit(track).entry.base.title] : [];
      });
      if (titles.length === 0) return true;
      await get().announce(unsavedMessage(titles, action), { severity: "error" });
      return false;
    }

    async function sendEdits(collectionId: string) {
      const sent: { id: string; before: TrackEntry; after: TrackEntry; edit: Edit }[] = [];
      for (const [id, edit] of edits) {
        if (edit.collectionId !== collectionId || !edit.waiting) continue;
        const before = findTrack(collectionId, id)!.entry;
        const after = applyTrackChange(before, edit.change);
        const change = trackChange(before, after);
        if (!change) {
          // Edited back to what's saved.
          edits.delete(id);
          continue;
        }
        const checked = storedEntrySchema.safeParse(after);
        if (!checked.success) {
          refuse(id, edit, checked.error.issues[0].message);
          continue;
        }
        const sending: Edit = { ...edit, change, waiting: false };
        edits.set(id, sending);
        sent.push({ id, before, after, edit: sending });
      }
      show();
      if (sent.length === 0) return;
      try {
        const saved = await client.editTracks(
          collectionId,
          sent.map(({ id, edit }) => ({ trackId: id, change: edit.change })),
        );
        // A track edited again meanwhile keeps what that changed, to save next, without what was
        // just saved, which Undo may take back first.
        for (const { id, before, after, edit } of sent) {
          const newer = edits.get(id);
          if (!newer) continue;
          const change =
            newer === edit ? undefined : trackChange(after, applyTrackChange(before, newer.change));
          if (change) edits.set(id, { ...newer, change });
          else edits.delete(id);
        }
        replace(saved);
        notify(`Saved ${tracksLabel(sent.map(({ after }) => ({ entry: after })))}`, async () => {
          const back = sent.map(({ id, before, after }) => ({
            trackId: id,
            change: trackChange(after, before)!,
          }));
          await inTurn(collectionId, async () =>
            replace(await client.editTracks(collectionId, back)),
          );
        });
      } catch (error) {
        for (const { id, edit } of sent) {
          if (edits.get(id) === edit) refuse(id, edit, errorMessage(error, "Saving"));
        }
        show();
        fail(error, "Saving");
      }
    }

    /** Save a change of a collection's order, showing it meanwhile, and report it with an Undo. */
    async function reorder(change: Reorder, message: string) {
      const { collectionId, trackIds, to } = change;
      const changing = collection(collectionId);
      if (!changing) return;
      const before = inShownOrder(changing).map(({ id }) => id);
      const after = placeTracks(before, trackIds, to);
      if (!after || after.every((id, index) => id === before[index])) return;
      reorders.add(change);
      show();
      try {
        await inTurn(collectionId, async () => {
          const saved = await client.reorderTracks(collectionId, trackIds, to);
          reorders.delete(change);
          replace(saved);
        });
        notify(message, () =>
          inTurn(collectionId, async () =>
            replace(await client.reorderTracks(collectionId, before, "start")),
          ),
        );
      } catch (error) {
        reorders.delete(change);
        show();
        fail(error, "Saving the order");
      }
    }

    const refuse = (id: string, edit: Edit, message: string) =>
      edits.set(id, { ...edit, waiting: false, status: { state: "failed", message } });

    /** Show a collection as the server returned it, adding it if it is new. */
    function replace(...changed: Collection[]) {
      const byId = new Map(changed.map((collection) => [collection.id, collection]));
      const kept = collections.map((current) => byId.get(current.id) ?? current);
      const added = changed.filter(({ id }) => !collections.some((current) => current.id === id));
      changes++;
      show([...kept, ...added]);
    }

    /** Report what was done, replacing the notice. */
    function notify(message: string, undo?: () => Promise<void>) {
      undoNotice = undo;
      set({
        notice: { key: crypto.randomUUID(), message, severity: "info", undoable: !!undo },
      });
    }

    const errorMessage = (error: unknown, action: string) =>
      error instanceof CollectionsRequestError
        ? error.message
        : `${action} failed: ${String(error)}`;

    function fail(error: unknown, action: string) {
      const message = errorMessage(error, action);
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
     * Send a deletion to Recently deleted, hiding what it takes away until the server answers,
     * and report it with an Undo that restores it, with any edits the server had refused.
     */
    async function deleteNow(deleting: Pending, message: string) {
      const collectionId = deleting.kind === "collection" ? deleting.id : deleting.collectionId;
      /** The tracks named, when it isn't the whole collection. */
      const named = deleting.kind === "tracks" ? new Set(deleting.ids) : undefined;
      sending.add(deleting);
      show();
      try {
        // Restoring brings back the edits made just before. Refused ones are only in this tab, and
        // go with their tracks, so Undo puts them back.
        await saveEdits(collectionId);
        const refused = [...edits].filter(
          ([id, edit]) => edit.collectionId === collectionId && (!named || named.has(id)),
        );
        let restoring: TrashItems;
        if (deleting.kind === "collection") {
          await inTurn(collectionId, () => client.remove(collectionId));
          collections = collections.filter(({ id }) => id !== deleting.id);
          restoring = { collectionIds: [deleting.id] };
        } else {
          const { removed } = await inTurn(collectionId, () =>
            client.removeTracks(collectionId, deleting.ids),
          );
          // Only the tracks this request named, so a later answer never brings others back. None
          // of them is left once it succeeds, even those another tab removed first.
          const gone = new Set(deleting.ids);
          collections = collections.map((each) =>
            each.id === deleting.collectionId
              ? { ...each, tracks: each.tracks.filter(({ id }) => !gone.has(id)) }
              : each,
          );
          restoring = { trackIds: removed };
        }
        changes++;
        // Nothing to restore when another tab already removed the tracks.
        const restorable = (restoring.collectionIds ?? restoring.trackIds ?? []).length > 0;
        notify(
          message,
          restorable
            ? async () => {
                const { collections: restored } = await inTurn(collectionId, () =>
                  client.restore(restoring),
                );
                for (const [id, edit] of refused) edits.set(id, edit);
                replace(...restored);
                await refreshTrash();
              }
            : undefined,
        );
      } catch (error) {
        fail(error, "Deleting");
      } finally {
        sending.delete(deleting);
        show();
      }
      await refreshTrash();
    }

    /**
     * List Recently deleted again, if a view has listed it. Never rejects. Like `refresh`, one
     * list is on its way at a time and one asked for meanwhile lists once more after, so an older
     * list never shows over a newer one; a failed list keeps the one shown.
     */
    function refreshTrash(): Promise<void> {
      if (get().trash.status === "idle") return Promise.resolve();
      if (trashListing) {
        relistTrash = true;
        return trashListing;
      }
      trashListing = (async () => {
        try {
          let listed: Trash;
          do {
            relistTrash = false;
            listed = await client.trash(assembly);
          } while (relistTrash);
          set({ trash: { status: "ready", trash: listed } });
        } catch {
          if (get().trash.status !== "ready") set({ trash: { status: "failed" } });
        } finally {
          trashListing = undefined;
        }
      })();
      return trashListing;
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
      tracksLabel(
        trackIds.flatMap((id) => {
          const track = findTrack(collectionId, id);
          return track ? [withEdit(track)] : [];
        }),
      );

    /** "Liver study" or "Liver enhancers" for one deleted item, "3 items" for more. */
    function trashLabel({ collectionIds = [], trackIds = [] }: TrashItems) {
      const trash = get().trash;
      const listed = trash.status === "ready" ? trash.trash : { collections: [], tracks: [] };
      const names = [
        ...collectionIds.map((id) => listed.collections.find((each) => each.id === id)?.name),
        ...trackIds.map((id) => listed.tracks.find((each) => each.id === id)?.entry.base.title),
      ];
      if (names.length === 1 && names[0]) return names[0];
      if (collectionIds.length === 0) return count(trackIds.length, "track");
      if (trackIds.length === 0) return count(collectionIds.length, "collection");
      return count(names.length, "item");
    }

    return {
      status: "idle",
      assembly,
      collections: [],
      edits: {},
      notice: undefined,
      library: {},
      trash: { status: "idle" },

      async load({ joinInFlight } = {}) {
        if (joinInFlight && listing) return listing;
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
          notify(`Created collection ${created.name}`);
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
          notify(`Renamed collection to ${renamed.name}`);
          return true;
        } catch (error) {
          fail(error, "Renaming the collection");
          return false;
        }
      },

      deleteCollection: (id) =>
        deleteNow({ kind: "collection", id }, `Deleted ${collectionName(id)}`),

      async addTracks(collectionId, tracks) {
        try {
          const { collection: changed, added } = await client.addTracks(collectionId, tracks);
          replace(changed);
          notify(`Added ${tracksLabel(tracks)} to ${changed.name}`, async () => {
            replace(
              (await client.removeTracks(changed.id, added, { permanently: true })).collection,
            );
          });
          return true;
        } catch (error) {
          fail(error, "Adding the tracks");
          return false;
        }
      },

      async replaceTracks(collectionId, tracks) {
        try {
          // As in `deleteNow`: Undo brings back the edits made just before, refused ones included.
          await saveEdits(collectionId);
          const refused = [...edits].filter(([, edit]) => edit.collectionId === collectionId);
          const answer = await client.replaceTracks(collectionId, tracks);
          const { collection: changed, added, replaced } = answer;
          replace(changed);
          notify(`Replaced the tracks in ${changed.name} with ${tracksLabel(tracks)}`, async () => {
            const undone = await client.undoReplace(changed.id, { added, replaced });
            for (const [id, edit] of refused) edits.set(id, edit);
            replace(undone);
            await refreshTrash();
          });
          await refreshTrash();
          return true;
        } catch (error) {
          fail(error, "Replacing the tracks");
          return false;
        }
      },

      editTracks(collectionId, trackIds, edit) {
        for (const id of trackIds) {
          const saved = findTrack(collectionId, id);
          if (!saved) continue;
          const shown = withEdit(saved).entry;
          const change = trackChange(shown, edit(shown, id));
          if (!change) continue;
          const earlier = edits.get(id)?.change;
          edits.set(id, {
            collectionId,
            change: earlier ? mergeTrackChanges(earlier, change) : change,
            status: { state: "saving" },
            waiting: true,
          });
        }
        show();
        scheduleSave(collectionId);
      },

      async retryEdits(trackIds) {
        const collectionIds = new Set<string>();
        for (const id of trackIds) {
          const edit = edits.get(id);
          if (edit?.status.state !== "failed") continue;
          edits.set(id, { ...edit, status: { state: "saving" }, waiting: true });
          collectionIds.add(edit.collectionId);
        }
        show();
        await Promise.all([...collectionIds].map(saveEdits));
      },

      revertEdits(trackIds) {
        for (const id of trackIds) if (edits.get(id)?.status.state === "failed") edits.delete(id);
        show();
      },

      reorderTracks(collectionId, trackIds, to) {
        const where = to === "start" ? " to the top" : to === "end" ? " to the bottom" : "";
        return reorder(
          { collectionId, trackIds, to },
          `Moved ${labelOf(collectionId, trackIds)}${where}`,
        );
      },

      saveOrder: (collectionId, trackIds) =>
        reorder(
          { collectionId, trackIds, to: "start" },
          `Saved the order of ${collectionName(collectionId)}`,
        ),

      removeTracks: (collectionId, trackIds) =>
        deleteNow(
          { kind: "tracks", collectionId, ids: trackIds },
          `Removed ${labelOf(collectionId, trackIds)} from ${collectionName(collectionId)}`,
        ),

      async copyTracks(from, to, trackIds) {
        if (!(await saveBefore("copied", from, trackIds))) return;
        const label = labelOf(from, trackIds);
        try {
          const { collection: target, added } = await client.copyTracks(from, to, trackIds);
          replace(target);
          notify(`Copied ${label} to ${target.name}`, async () => {
            replace((await client.removeTracks(to, added, { permanently: true })).collection);
          });
        } catch (error) {
          fail(error, "Copying the tracks");
        }
      },

      async moveTracks(from, to, trackIds) {
        if (!(await saveBefore("moved", from, trackIds))) return;
        const label = labelOf(from, trackIds);
        try {
          const moved = await client.moveTracks(from, to, trackIds);
          replace(moved.from, moved.to);
          notify(`Moved ${label} to ${moved.to.name}`, async () => {
            const back = await client.moveTracks(to, from, moved.moved);
            replace(back.from, back.to);
          });
        } catch (error) {
          fail(error, "Moving the tracks");
        }
      },

      async announce(message, { severity = "info", undo, link } = {}) {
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

      async loadTrash() {
        if (get().trash.status !== "ready") set({ trash: { status: "loading" } });
        await refreshTrash();
      },

      async restore(items) {
        try {
          const { collections: restored } = await client.restore(items);
          replace(...restored);
          notify(`Restored ${trashLabel(items)}`);
        } catch (error) {
          fail(error, "Restoring");
        }
        await refreshTrash();
      },

      async deleteForever(items) {
        try {
          await client.deleteForever(items);
          notify(`Deleted ${trashLabel(items)} forever`);
        } catch (error) {
          fail(error, "Deleting");
        }
        await refreshTrash();
      },

      async emptyTrash() {
        try {
          const emptied = await client.emptyTrash(assembly);
          const label =
            emptied.tracks === 0
              ? count(emptied.collections, "collection")
              : emptied.collections === 0
                ? count(emptied.tracks, "track")
                : count(emptied.collections + emptied.tracks, "item");
          notify(`Deleted ${label} forever`);
        } catch (error) {
          fail(error, "Deleting");
        }
        await refreshTrash();
      },

      async dismiss() {
        undoNotice = undefined;
        set({ notice: undefined });
      },
    };
  });
}

export type CollectionsStore = ReturnType<typeof createCollectionsStore>;
