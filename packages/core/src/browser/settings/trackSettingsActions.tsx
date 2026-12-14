import type { TrackMutationResult } from "../../modules/types";
import { useGenomeBrowser, useTrackMutationGate } from "../state/browserContextState";
import {
  findTrackSet,
  getToggledTrackPins,
  getTrackSet,
  isTrackPinned,
  isTrackSetPinned,
} from "../state/trackSets";

/** A track's pin and remove actions, with what a header shows beside them. */
export type TrackSettingsActions = {
  /** The track's title, or undefined once the track is gone. */
  title: string | undefined;
  /** The track's color, or undefined once the track is gone. */
  color: string | undefined;
  /** Whether the track, or the track set it belongs to, is pinned. */
  isPinned: boolean;
  /** The pin action's name: Pin or Unpin, track or track set. */
  pinLabel: string;
  /** Whether browser interactions are blocked, which blocks both actions. */
  isInteractionBlocked: boolean;
  /** Pins or unpins the track, or its whole track set, and returns why it could not. */
  togglePin: () => TrackMutationResult;
  /** Removes the track, and returns why it could not. */
  remove: () => TrackMutationResult;
};

/**
 * A track's pin and remove actions, as its settings offer them, wherever they show. Pinning a
 * track in a set pins the whole set. Both are blocked while interactions are.
 */
export function useTrackSettingsActions(trackId: string): TrackSettingsActions {
  const { useTrackStore } = useGenomeBrowser();
  const title = useTrackStore((state) => state.getTrack(trackId)?.base.title);
  const color = useTrackStore((state) => state.getTrack(trackId)?.base.color);
  const trackSet = useTrackStore((state) => findTrackSet(trackId, state.trackSets));
  const isPinned = useTrackStore((state) =>
    isTrackPinned(trackId, state.trackSets, state.pinnedTrackIds),
  );
  const setPinnedTrackIds = useTrackStore((state) => state.setPinnedTrackIds);
  const removeTrack = useTrackStore((state) => state.removeTrack);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();

  const pinLabel = trackSet
    ? isPinned
      ? "Unpin track set"
      : "Pin track set"
    : isPinned
      ? "Unpin track"
      : "Pin track";

  return {
    title,
    color,
    isPinned,
    pinLabel,
    isInteractionBlocked,
    togglePin: () =>
      runTrackMutation(() =>
        setPinnedTrackIds(
          getToggledTrackPins(useTrackStore.getState(), trackSet?.trackIds ?? [trackId]),
        ),
      ),
    remove: () => runTrackMutation(() => removeTrack(trackId)),
  };
}

/** A track set's pin and remove actions, with the title a header shows beside them. */
export type TrackSetSettingsActions = {
  /** The track set's title, or undefined once the track set is gone. */
  title: string | undefined;
  /** Whether the track set is pinned. */
  isPinned: boolean;
  /** The pin action's name: Pin track set or Unpin track set. */
  pinLabel: string;
  /** Whether browser interactions are blocked, which blocks both actions. */
  isInteractionBlocked: boolean;
  /** Pins or unpins every track in the set, and returns why it could not. */
  togglePin: () => TrackMutationResult;
  /**
   * Removes the track set, keeping its tracks as standalone tracks, and returns why it could
   * not.
   */
  remove: () => TrackMutationResult;
};

/**
 * A track set's pin and remove actions, as its settings offer them, wherever they show. Both
 * are blocked while interactions are.
 */
export function useTrackSetSettingsActions(trackSetId: string): TrackSetSettingsActions {
  const { useTrackStore } = useGenomeBrowser();
  const trackSet = useTrackStore((state) => getTrackSet(trackSetId, state.trackSets));
  const isPinned = useTrackStore((state) =>
    isTrackSetPinned(getTrackSet(trackSetId, state.trackSets), new Set(state.pinnedTrackIds)),
  );
  const setPinnedTrackIds = useTrackStore((state) => state.setPinnedTrackIds);
  const ungroupTrackSet = useTrackStore((state) => state.ungroupTrackSet);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  return {
    title: trackSet?.title,
    isPinned,
    pinLabel: isPinned ? "Unpin track set" : "Pin track set",
    isInteractionBlocked,
    togglePin: () =>
      runTrackMutation(() =>
        setPinnedTrackIds(getToggledTrackPins(useTrackStore.getState(), trackSet?.trackIds ?? [])),
      ),
    remove: () => runTrackMutation(() => ungroupTrackSet(trackSetId)),
  };
}

export function RemoveGlyph({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M4 7h16" />
      <path d="M10 3h4" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </svg>
  );
}

export function PinGlyph({ pinned, size = 18 }: { pinned: boolean; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
    >
      <path d="M9 3h6l-1 7 4 4v2H6v-2l4-4z" fill={pinned ? "currentColor" : "none"} />
      <path d="M12 16v5" />
    </svg>
  );
}
