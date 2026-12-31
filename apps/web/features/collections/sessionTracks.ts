"use client";

import type { AnyTrackInstance, TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { maxSessionTracks } from "../browser/limits";
import { removeTracks, restoreTracks, type RemovedTracks } from "../browser/manageTracks/trackList";
import { limitFailure } from "../browser/urlTracks";
import { useCollections } from "./CollectionsProvider";
import type { AnnounceOptions, CollectionsState } from "./collectionsStore";
import { libraryTrackSetTitle } from "./library";
import {
  loadMessage,
  loadTracks,
  planLoad,
  sessionTrack,
  tracksLabel,
  type LoadOutcome,
} from "./loadTracks";
import { entryFromTrack } from "./trackEntry";
import { trackFile } from "./trackFile";
import { distinctVersions, heightAfter, sameVersion, sessionVersions } from "./trackVersions";
import type { TrackRow } from "./views";

/**
 * The open session, which the Collections page adds tracks to and removes them from. The app
 * passes it in, as collections don't depend on sessions. `signal` aborts once the session is
 * replaced or closed. While an agent has control of the session, the page changes none of its
 * tracks: `locked` says so as of the render that made it, which the page shows, and `isLocked`
 * says so now, for what runs later, such as a notice's Undo.
 */
export type OpenSession = {
  assembly: string;
  trackStore: TrackStoreInstance;
  signal: AbortSignal;
  locked: boolean;
  isLocked: () => boolean;
};

/**
 * What adding tracks to the session would do: how many it adds, skips as the session shows their
 * files, leaves out as identical copies of others it adds, and has room for.
 */
export type AddPlan = { adding: number; skipped: number; copies: number; room: number };

/** A session track to switch to a row's version of it. */
export type TrackSwitch = { row: TrackRow; trackId: string };

/** The session tracks that switching to rows' versions would change, or why it can't tell. */
export type SwitchPlan = { switches: readonly TrackSwitch[]; problem?: string };

/**
 * What removing rows from the session would do: how many of them it shows, in how many tracks,
 * and whether to ask first. It asks when any one row takes several tracks, such as every version
 * the session shows of a row it doesn't have as it is. The totals can't tell, as rows of one file
 * can take the same tracks.
 */
export type RemovePlan = { shown: number; tracks: number; asks: boolean };

/**
 * Adding tracks to the open session, switching its tracks to other versions, and removing them, as
 * the Collections page and the Tracks panel offer it. Each change is reported, offering Undo.
 */
export type SessionTracks = {
  /** The session's tracks, which `markInSession` compares rows with. */
  tracks: readonly AnyTrackInstance[];
  /** Whether an agent has control, so nothing is added, switched, or removed. */
  locked: boolean;
  /** What adding `rows` would do now. */
  planAdd(rows: readonly TrackRow[]): AddPlan;
  /**
   * Add `rows`, less those whose file the session shows and further copies of one version, unless
   * the hook was asked for every copy. Returns whether any were added. Every track of a Library collection marked `addsAsTrackSet` goes in as a track
   * set.
   */
  add(rows: readonly TrackRow[]): boolean;
  /** Add `row` as one more track, though the session shows its file. Returns whether it did. */
  addAnother(row: TrackRow): boolean;
  /** What switching the session's tracks to the versions `rows` are would do now. */
  planSwitch(rows: readonly TrackRow[]): SwitchPlan;
  /**
   * Switch session tracks to rows' versions, each in its place, its track set, and its visibility.
   * Returns whether any were.
   */
  switchTo(switches: readonly TrackSwitch[]): boolean;
  /** What removing `rows` would do now. */
  planRemove(rows: readonly TrackRow[]): RemovePlan;
  /**
   * Remove the session's tracks of the rows' versions, and for a row it shows only other versions
   * of, all of those. Undo puts them back where they were. Returns whether any were removed.
   */
  remove(rows: readonly TrackRow[]): boolean;
};

/**
 * Adding to, switching, and removing from `session`, following its tracks as they change, or undefined while
 * none is open. `library` is whether the rows are the Library's, whose tracks keep their data
 * source fixed. An add offers Open, to see the tracks in the browser, unless `offerOpen` is false,
 * as beside the browser. Copies of one version go in once, unless `everyCopy` is true, as for
 * files someone listed twice. Session changes only show: they change no selection, filter, or grouping.
 */
export function useSessionTracks(
  session: OpenSession | undefined,
  library: boolean,
  { offerOpen = true, everyCopy = false }: { offerOpen?: boolean; everyCopy?: boolean } = {},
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
    () =>
      session &&
      tracks &&
      sessionTracks(session, tracks, { library, offerOpen, everyCopy }, announce),
    [session, tracks, library, offerOpen, everyCopy, announce],
  );
}

function sessionTracks(
  session: OpenSession,
  tracks: readonly AnyTrackInstance[],
  { library, offerOpen, everyCopy }: { library: boolean; offerOpen: boolean; everyCopy: boolean },
  announce: CollectionsState["announce"],
): SessionTracks {
  const { trackStore } = session;
  const versions = sessionVersions(tracks);
  const toAdd = (rows: readonly TrackRow[]) => (everyCopy ? rows : distinctVersions(rows));
  /** How many of `rows` an add to a session showing `shown` adds, skips, and leaves out. */
  function counts(rows: readonly TrackRow[], shown: readonly AnyTrackInstance[]) {
    const { fresh, skipped } = planLoad(shown, rows);
    const adding = toAdd(fresh).length;
    return { adding, skipped, copies: fresh.length - adding };
  }
  /** Whether the session can change now. Reports why not when an agent has taken control. */
  function open() {
    if (session.signal.aborted) return false;
    return !session.isLocked() || unchanged(lockedMessage);
  }
  const link = offerOpen ? { link: { label: "Open", href: "/browser" } } : {};
  /** Reports a change, and what its Undo and Open do. Returns true, as the session changed. */
  function changed(message: string, options: AnnounceOptions) {
    // oxlint-disable-next-line typescript/no-floating-promises -- Only shows a notice.
    void announce(message, options);
    return true;
  }
  /** Reports why nothing changed. Returns false, as the session is as it was. */
  function unchanged(message: string, severity: AnnounceOptions["severity"] = "error") {
    // oxlint-disable-next-line typescript/no-floating-promises -- Only shows a notice.
    void announce(message, { severity });
    return false;
  }
  function reportAdd(outcome: LoadOutcome, copies = 0) {
    const message = loadMessage(outcome, copies);
    if (!outcome.ok) return unchanged(message);
    const { ids, added } = outcome;
    if (ids.length === 0) return unchanged(message, "info");
    return changed(message, { undo: () => takeBack(session, ids, added), ...link });
  }
  return {
    tracks,
    locked: session.locked,
    planAdd: (rows) => ({
      ...counts(rows, tracks),
      room: Math.max(0, maxSessionTracks - tracks.length),
    }),
    add(rows) {
      if (!open()) return false;
      const title = library ? libraryTrackSetTitle(rows.map(({ id }) => id)) : undefined;
      const adding = toAdd(rows).map(({ entry }) => ({ entry, library }));
      // Of the rows given, as the button that added them counts.
      const { skipped, copies } = counts(rows, trackStore.getState().tracks);
      const outcome = loadTracks(
        trackStore,
        adding,
        title === undefined ? [] : [{ title, tracks: adding }],
      );
      return reportAdd(outcome.ok ? { ...outcome, skipped } : outcome, copies);
    },
    addAnother({ entry }) {
      if (!open()) return false;
      const loading = { entry, library };
      const track = sessionTrack(loading);
      const result =
        limitFailure(trackStore, 1) ?? trackStore.getState().applyTrackChanges({ add: [track] });
      const { id, title } = track.base;
      return reportAdd(
        result.ok ? { ok: true, added: [title], ids: [id], loaded: [loading], skipped: 0 } : result,
      );
    },
    planSwitch(rows) {
      const chosen = distinctVersions(rows);
      const ofFile = Map.groupBy(chosen, ({ entry }) => trackFile(entry));
      const switching = chosen.flatMap((row) => {
        const shown = versions(row.entry);
        return shown.state === "other" ? [{ row, tracks: shown.tracks }] : [];
      });
      // Which version goes where is a choice that only each row's own menu can offer.
      const problem = switching.some(({ row }) => ofFile.get(trackFile(row.entry))!.length > 1)
        ? "several versions of one track"
        : switching.some(({ tracks }) => tracks.length > 1)
          ? "shown in several tracks"
          : undefined;
      return {
        switches: switching.map(({ row, tracks }) => ({ row, trackId: tracks[0].base.id })),
        ...(problem && { problem }),
      };
    },
    switchTo(switches) {
      if (!open()) return false;
      const chosen = new Map(switches.map(({ trackId, row }) => [trackId, row.entry]));
      const before = trackStore.getState().tracks.filter(({ base }) => chosen.has(base.id));
      const after = before.map((track) => {
        const entry = chosen.get(track.base.id)!;
        const { base, ...rest } = sessionTrack({ entry, library });
        return {
          ...rest,
          base: { ...base, id: track.base.id, height: heightAfter(entry, track.base) },
        };
      });
      if (before.length === 0) return unchanged("The session no longer has that track.");
      const result = replaceTracks(trackStore, after);
      return result.ok
        ? changed(switchedMessage(before, after), {
            undo: () => switchBack(session, before, after),
            ...link,
          })
        : unchanged(result.error);
    },
    planRemove(rows) {
      const { shown, ids } = tracksOfRows(rows, versions);
      return {
        shown: shown.length,
        tracks: ids.size,
        asks: shown.some((tracks) => tracks.length > 1),
      };
    },
    remove(rows) {
      if (!open()) return false;
      const { ids } = tracksOfRows(rows, sessionVersions(trackStore.getState().tracks));
      if (ids.size === 0) return false;
      const result = removeTracks(trackStore, [...ids]);
      if (!result.ok) return unchanged(result.error);
      const { removed } = result;
      const titles = removed.tracks.map(({ base }) => base.title);
      return changed(`Removed ${tracksLabel(titles)} from the session.`, {
        undo: () => putBack(session, removed),
      });
    },
  };
}

/**
 * The tracks a session shows each of `rows` in, as `versions` has them, leaving out rows it
 * doesn't show, and the IDs of them all: a row's own version, or for a row it shows only other
 * versions of, all of those.
 */
function tracksOfRows(rows: readonly TrackRow[], versions: ReturnType<typeof sessionVersions>) {
  const shown = rows.flatMap(({ entry }) => {
    const row = versions(entry);
    return row.state === "none" ? [] : [row.tracks];
  });
  return { shown, ids: new Set(shown.flat().map(({ base }) => base.id)) };
}

/** Puts tracks in place of the session's with the same IDs, in one change. */
function replaceTracks(trackStore: TrackStoreInstance, next: readonly AnyTrackInstance[]) {
  const byId = new Map(next.map((track) => [track.base.id, track]));
  const { tracks, setTracks } = trackStore.getState();
  return setTracks(tracks.map((track) => byId.get(track.base.id) ?? track));
}

type Titled = { base: { title: string } };

/** What a switch did: one track by its title before and after, or several by their count. */
function switchedMessage(before: readonly Titled[], after: readonly Titled[]) {
  const label = tracksLabel(before.map(({ base }) => base.title));
  const next = after[0].base.title;
  return before.length === 1 && next !== label
    ? `Switched ${label} to ${next}.`
    : `Switched ${label} to this collection’s ${before.length === 1 ? "version" : "versions"}.`;
}

/** Why the session stays as it is when an agent has control of it by the time it would change. */
const lockedMessage = "An agent has control of the session, so it stays as it is.";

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
  if (isLocked()) return lockedMessage;
  const shown = new Set(trackStore.getState().tracks.map(({ base }) => base.id));
  const removed = trackStore
    .getState()
    .applyTrackChanges({ remove: ids.filter((id) => shown.has(id)) });
  return removed.ok ? `Removed ${tracksLabel(titles)} from the session.` : removed.error;
}

/**
 * Put switched tracks back as they were `before`, those still in the session, while it is open,
 * returning what to report. A track changed since the switch made it as it was `after` stays, so
 * no later edit is lost.
 */
function switchBack(
  { trackStore, signal, isLocked }: OpenSession,
  before: readonly AnyTrackInstance[],
  after: readonly AnyTrackInstance[],
) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay as they are.";
  if (isLocked()) return lockedMessage;
  const switched = new Map(after.map((track) => [track.base.id, entryFromTrack(track)]));
  const shown = trackStore.getState().tracks.filter(({ base }) => switched.has(base.id));
  if (shown.length === 0) return "The session no longer has those tracks.";
  const isChanged = (track: AnyTrackInstance) =>
    !sameVersion(entryFromTrack(track), switched.get(track.base.id)!);
  const changed = shown.filter(isChanged).map(({ base }) => base.title);
  const stay =
    changed.length === 1
      ? `${changed[0]} has changed since, so it stays as it is.`
      : `${tracksLabel(changed)} have changed since, so they stay as they are.`;
  if (changed.length === shown.length) return stay;
  const unchangedIds = new Set(
    shown.filter((track) => !isChanged(track)).map(({ base }) => base.id),
  );
  const back = before.filter(({ base }) => unchangedIds.has(base.id));
  const result = replaceTracks(trackStore, back);
  if (!result.ok) return result.error;
  const message = `Switched ${tracksLabel(back.map(({ base }) => base.title))} back.`;
  return changed.length === 0 ? message : `${message} ${stay}`;
}

/**
 * Put removed tracks back where they were in the session that had them, while it is open. A track
 * the session shows the same version of again, such as one added since, stays out rather than show
 * twice. Returns what to report.
 */
function putBack({ trackStore, signal, isLocked }: OpenSession, removed: RemovedTracks) {
  if (signal.aborted) return "That session is no longer open, so its tracks stay removed.";
  if (isLocked()) return lockedMessage;
  const versions = sessionVersions(trackStore.getState().tracks);
  const tracks = removed.tracks.filter((track) => versions(entryFromTrack(track)).state !== "this");
  if (tracks.length === 0) return "The session shows those tracks again, so it stays as it is.";
  const restored = restoreTracks(trackStore, { ...removed, tracks });
  return restored.ok
    ? `Put ${tracksLabel(tracks.map(({ base }) => base.title))} back in the session.`
    : restored.error;
}

/** Why the session can't take changes now, if it can't: an agent has control. */
const lockedLabel = "Agent has control";

/**
 * The add button's label for a plan, and whether it can add: the count it adds and skips, or why
 * it can't, such as a session with no room for them.
 */
export function addLabel(
  { adding, skipped, room }: Omit<AddPlan, "copies">,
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

/** Why the session can't take one more track now, if it can't, as its button's label. */
export const addOneLabel = (session: SessionTracks) =>
  addLabel({ ...session.planAdd([]), adding: 1 }, session.locked);

/** The switch button's label for a plan: how many tracks it switches, or why it can't tell. */
export const switchLabel = ({ switches, problem }: SwitchPlan) =>
  problem === undefined
    ? { label: `Switch ${switches.length} in session`, disabled: false }
    : { label: `Can’t switch: ${problem}`, disabled: true };

/** The remove button's label for a plan, counting the session tracks it takes. */
export function removeLabel(
  { tracks }: RemovePlan,
  locked = false,
): { label: string; disabled: boolean } {
  if (locked) return { label: lockedLabel, disabled: true };
  return { label: `Remove ${tracks} from session`, disabled: tracks === 0 };
}
