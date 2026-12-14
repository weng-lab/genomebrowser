"use client";

import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { maxSessionTracks } from "../browser/limits";
import { limitFailure } from "../browser/urlTracks";
import { useCollections } from "./CollectionsProvider";
import { loadMessage, loadTracks, planLoad, tracksLabel } from "./loadTracks";
import { trackFile, type TrackRow } from "./views";

/**
 * The open session, which the Collections page adds tracks to and removes them from. The app
 * passes it in, as collections don't depend on sessions. `signal` aborts once the session is
 * replaced or closed. While `locked`, an agent has control of the session, so the page changes
 * none of its tracks.
 */
export type OpenSession = { trackStore: TrackStoreInstance; signal: AbortSignal; locked: boolean };

/** What adding tracks to the session would do: how many it adds, skips, and has room for. */
export type AddPlan = { adding: number; skipped: number; room: number };

/** What removing rows from the session would do: how many of their files it shows, in how many tracks. */
export type RemovePlan = { files: number; tracks: number };

/** Adding tracks to the open session and removing them, as the Collections page offers it. */
export type SessionTracks = {
  /** The files the session shows, as type and data URL, so rows can show they're in it. */
  files: ReadonlySet<string>;
  /** Whether an agent has control, so nothing is added or removed. */
  locked: boolean;
  /** What adding `rows` would do now. */
  planAdd(rows: readonly TrackRow[]): AddPlan;
  /** Add `rows` and report it, offering Undo and Open. Returns whether any were added. */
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
 * source fixed. Session changes only show: they change no selection, filter, or grouping.
 */
export function useSessionTracks(
  session: OpenSession | undefined,
  library: boolean,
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
  const files = useMemo(
    () => tracks && new Set(tracks.flatMap((track) => trackFile(track) ?? [])),
    [tracks],
  );
  if (!session || !tracks || !files) return undefined;
  const open = () => !session.locked && !session.signal.aborted;
  return {
    files,
    locked: session.locked,
    planAdd(rows) {
      const { fresh, skipped } = planLoad(tracks, rows);
      return { adding: fresh.length, skipped, room: Math.max(0, maxSessionTracks - tracks.length) };
    },
    add(rows) {
      if (!open()) return false;
      const outcome = loadTracks(
        session.trackStore,
        rows.map(({ entry }) => ({ entry, library })),
      );
      const added = outcome.ok && outcome.ids.length > 0 ? outcome : undefined;
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void announce(loadMessage(outcome), {
        severity: outcome.ok ? "info" : "error",
        ...(added && {
          undo: () => takeBack(session, added.ids, added.added),
          link: { label: "Open", href: "/browser" },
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
function takeBack({ trackStore, signal }: OpenSession, ids: readonly string[], titles: string[]) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay.";
  const shown = new Set(trackStore.getState().tracks.map(({ base }) => base.id));
  const removed = trackStore
    .getState()
    .applyTrackChanges({ remove: ids.filter((id) => shown.has(id)) });
  return removed.ok ? `Removed ${tracksLabel(titles)} from the session.` : removed.error;
}

/**
 * Add removed tracks back to the session that had them, while it is open, at the bottom: where
 * they were, their track sets, and whether they were hidden aren't restored. Returns what to report.
 */
function putBack({ trackStore, signal }: OpenSession, removed: readonly AnyTrackInstance[]) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay removed.";
  const shown = new Set(trackStore.getState().tracks.map(({ base }) => base.id));
  const missing = removed.filter(({ base }) => !shown.has(base.id));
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
