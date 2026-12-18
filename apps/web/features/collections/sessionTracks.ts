"use client";

import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { maxSessionTracks } from "../browser/limits";
import { limitFailure } from "../browser/urlTracks";
import { useCollections } from "./CollectionsProvider";
import type { CollectionsState } from "./collectionsStore";
import { libraryTrackSetTitle } from "./library";
import { loadMessage, loadTracks, planLoad, tracksLabel } from "./loadTracks";
import { trackFile } from "./trackFile";
import type { TrackRow } from "./views";

/**
 * The open session, which the Collections page adds tracks to and removes them from. The app
 * passes it in, as collections don't depend on sessions. `signal` aborts once the session is
 * replaced or closed. While an agent has control of the session, the page changes none of its
 * tracks: `locked` says so as of the render that made it, which the page shows, and `isLocked`
 * says so now, for what runs later, such as a notice's Undo.
 */
export type OpenSession = {
  trackStore: TrackStoreInstance;
  signal: AbortSignal;
  locked: boolean;
  isLocked: () => boolean;
};

/** What adding tracks to the session would do: how many it adds, skips, and has room for. */
export type AddPlan = { adding: number; skipped: number; room: number };

/** What removing rows from the session would do: how many of their files it shows, in how many tracks. */
export type RemovePlan = { files: number; tracks: number };

/**
 * Whether to ask before removing: when the session shows one of the files in several tracks,
 * which may have different settings, as removing takes them all.
 */
export const asksBeforeRemoving = ({ files, tracks }: RemovePlan) => tracks > files;

/** Adding tracks to the open session and removing them, as the Collections page and the Tracks panel offer it. */
export type SessionTracks = {
  /** The files the session shows, as type and data URL, so rows can show they're in it. */
  files: ReadonlySet<string>;
  /** Whether an agent has control, so nothing is added or removed. */
  locked: boolean;
  /** What adding `rows` would do now. */
  planAdd(rows: readonly TrackRow[]): AddPlan;
  /**
   * Add `rows` and report it, offering Undo and Open. Returns whether any were added. Every track
   * of a Library collection marked `addsAsTrackSet` goes in as a track set.
   */
  add(rows: readonly TrackRow[]): boolean;
  /** What removing `rows` would do now. */
  planRemove(rows: readonly TrackRow[]): RemovePlan;
  /**
   * Remove every session track that shows one of the rows' files, and report it, offering Undo,
   * which puts them back at the bottom. Returns whether any were removed.
   */
  remove(rows: readonly TrackRow[]): boolean;
};

/**
 * Adding to and removing from `session`, following its tracks as they change, or undefined while
 * none is open. `library` is whether the rows are the Library's, whose tracks keep their data
 * source fixed. An add offers Open, to see the tracks in the browser, unless `offerOpen` is false,
 * as beside the browser. Session changes only show: they change no selection, filter, or grouping.
 */
export function useSessionTracks(
  session: OpenSession | undefined,
  library: boolean,
  { offerOpen = true }: { offerOpen?: boolean } = {},
): SessionTracks | undefined {
  const announce = useCollections((state) => state.announce);
  const trackStore = session?.trackStore;
  const subscribe = useCallback(
    (onChange: () => void) => trackStore?.subscribe(onChange) ?? (() => {}),
    [trackStore],
  );
  const tracks = useSyncExternalStore(
    subscribe,
    () => trackStore?.getState().tracks,
    () => undefined,
  );
  // The same object until the session or its tracks change, as grids rebuild their columns from it.
  return useMemo(
    () => session && tracks && sessionTracks(session, tracks, { library, offerOpen }, announce),
    [session, tracks, library, offerOpen, announce],
  );
}

function sessionTracks(
  session: OpenSession,
  tracks: readonly AnyTrackInstance[],
  { library, offerOpen }: { library: boolean; offerOpen: boolean },
  announce: CollectionsState["announce"],
): SessionTracks {
  const files = sessionFiles(tracks);
  const open = () => !session.isLocked() && !session.signal.aborted;
  return {
    files,
    locked: session.locked,
    planAdd(rows) {
      const { fresh, skipped } = planLoad(tracks, rows);
      return { adding: fresh.length, skipped, room: Math.max(0, maxSessionTracks - tracks.length) };
    },
    add(rows) {
      if (!open()) return false;
      const title = library ? libraryTrackSetTitle(rows.map(({ id }) => id)) : undefined;
      const tracks = rows.map(({ entry }) => ({ entry, library }));
      const outcome = loadTracks(
        session.trackStore,
        tracks,
        title === undefined ? [] : [{ title, tracks }],
      );
      const added = outcome.ok && outcome.ids.length > 0 ? outcome : undefined;
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void announce(loadMessage(outcome), {
        severity: outcome.ok ? "info" : "error",
        ...(added && {
          undo: () => takeBack(session, added.ids, added.added),
          ...(offerOpen && { link: { label: "Open", href: "/browser" } }),
        }),
      });
      return added !== undefined;
    },
    planRemove(rows) {
      const shown = rowFiles(rows, files);
      return {
        files: shown.size,
        tracks: tracks.filter((track) => shown.has(trackFile(track) ?? "")).length,
      };
    },
    remove(rows) {
      if (!open()) return false;
      const shown = rowFiles(rows, files);
      const removed = session.trackStore
        .getState()
        .tracks.filter((track) => shown.has(trackFile(track) ?? ""));
      if (removed.length === 0) return false;
      const result = session.trackStore
        .getState()
        .applyTrackChanges({ remove: removed.map(({ base }) => base.id) });
      const titles = removed.map(({ base }) => base.title);
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void announce(result.ok ? `Removed ${tracksLabel(titles)} from the session.` : result.error, {
        severity: result.ok ? "info" : "error",
        ...(result.ok && { undo: () => putBack(session, removed) }),
      });
      return result.ok;
    },
  };
}

/** The files `tracks` show, as type and data URL. */
function sessionFiles(tracks: readonly AnyTrackInstance[]): ReadonlySet<string> {
  return new Set(tracks.flatMap((track) => trackFile(track) ?? []));
}

/** Why Undo leaves the session as it is while an agent has control of it. */
const lockedUndo = "An agent has control of the session, so it stays as it is.";

/** The files of `rows` that the session shows, which `files` lists. */
function rowFiles(rows: readonly TrackRow[], files: ReadonlySet<string>) {
  return new Set(
    rows.flatMap(({ entry }) => trackFile(entry) ?? []).filter((file) => files.has(file)),
  );
}

/**
 * Remove the tracks an add put in the session, those still there, while that session is open,
 * returning what to report.
 */
function takeBack(
  { trackStore, signal, isLocked }: OpenSession,
  ids: readonly string[],
  titles: string[],
) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay.";
  if (isLocked()) return lockedUndo;
  const shown = new Set(trackStore.getState().tracks.map(({ base }) => base.id));
  const removed = trackStore
    .getState()
    .applyTrackChanges({ remove: ids.filter((id) => shown.has(id)) });
  return removed.ok ? `Removed ${tracksLabel(titles)} from the session.` : removed.error;
}

/**
 * Add removed tracks back to the session that had them, while it is open, at the bottom: where
 * they were, their track sets, and whether they were hidden aren't restored. A track whose file
 * the session shows again, such as one added since, stays out, so no file shows twice. Returns
 * what to report.
 */
function putBack(
  { trackStore, signal, isLocked }: OpenSession,
  removed: readonly AnyTrackInstance[],
) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay removed.";
  if (isLocked()) return lockedUndo;
  const { tracks } = trackStore.getState();
  const ids = new Set(tracks.map(({ base }) => base.id));
  const files = sessionFiles(tracks);
  const missing = removed.filter(
    (track) => !ids.has(track.base.id) && !files.has(trackFile(track) ?? ""),
  );
  if (missing.length === 0) return "The session shows those files again, so it stays as it is.";
  const refused = limitFailure(trackStore, missing.length);
  if (refused) return refused.error;
  const added = trackStore.getState().applyTrackChanges({ add: missing });
  const label = tracksLabel(missing.map(({ base }) => base.title));
  return added.ok ? `Put ${label} back at the bottom of the session.` : added.error;
}

/** Why the session can't take changes now, if it can't: an agent has control. */
const lockedLabel = "Agent has control";

/**
 * The add button's label for a plan, and whether it can add: the count it adds and skips, or why
 * it can't, such as a session with no room for them.
 */
export function addLabel(
  { adding, skipped, room }: AddPlan,
  locked = false,
): { label: string; disabled: boolean } {
  if (locked) return { label: lockedLabel, disabled: true };
  if (adding === 0) return { label: "Already in session", disabled: true };
  if (adding > room)
    return {
      label: room === 0 ? "Session is full" : `Session has room for ${room}`,
      disabled: true,
    };
  const already = skipped === 0 ? "" : ` (${skipped} already in session)`;
  return { label: `Add ${adding} to session${already}`, disabled: false };
}

/** The remove button's label for a plan, counting the rows' files the session shows. */
export function removeLabel(
  { files }: RemovePlan,
  locked = false,
): { label: string; disabled: boolean } {
  if (locked) return { label: lockedLabel, disabled: true };
  return { label: `Remove ${files} from session`, disabled: files === 0 };
}
