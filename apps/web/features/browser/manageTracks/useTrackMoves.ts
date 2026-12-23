"use client";

import type {
  TrackBlock,
  TrackMoveDestination,
  TrackMoveSource,
  TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import { useState } from "react";
import { flushSync } from "react-dom";
import { getTrackStep, placeMessage } from "./trackDrop";
import type { TrackListResult } from "./trackList";

/**
 * Moves Manage tracks' tracks and sets, from a drag or the keyboard: `move` puts one where a
 * drop says, and `step` one place up or down. `moved` says where it went, for screen readers.
 * Neither moves anything while an agent has control, and `report` hears why not.
 */
export function useTrackMoves({
  trackStore,
  blocks,
  title,
  canChange,
  report,
}: {
  trackStore: TrackStoreInstance;
  blocks: readonly TrackBlock[];
  title: (source: TrackMoveSource) => string;
  canChange: () => boolean;
  report: (result: TrackListResult) => boolean;
}) {
  const [moved, setMoved] = useState("");
  /** Moves `source` to `destination`, or, without one, says it stayed. */
  const move = (source: TrackMoveSource, destination: TrackMoveDestination | undefined) => {
    const name = title(source);
    // Cleared first, so the same message again is announced again.
    flushSync(() => setMoved(""));
    if (!destination) return setMoved(`${name} stayed in place.`);
    if (!canChange())
      return report({
        ok: false,
        error: "An agent has control of the session, so the tracks stay where they are.",
      });
    const before = trackStore.getState();
    if (!report(before.moveTrackItem(source, destination))) return;
    const after = trackStore.getState();
    // A drop in its own place changes nothing.
    setMoved(
      after.order === before.order && after.trackSets === before.trackSets
        ? `${name} stayed in place.`
        : placeMessage(after, source, name),
    );
  };
  /**
   * Moves `source` one place, keeping focus on its row: reordering can move the row's element,
   * which drops its focus.
   */
  const step = (source: TrackMoveSource, direction: -1 | 1) => {
    const destination = getTrackStep(blocks, source, direction);
    if (!destination) return;
    const focused = document.activeElement;
    flushSync(() => move(source, destination));
    if (focused instanceof HTMLElement && document.activeElement !== focused) focused.focus();
  };
  return { moved, move, step };
}
