import type { TrackStore } from "@weng-lab/genomebrowser";
import { useMemo, useReducer } from "react";
import type { CompiledTrackCollections } from "../collection/collectionCompilation";
import type { TrackSelectInteractionResolver } from "../collection/collectionInteraction";
import { createSelectionByCollection } from "../collection/collectionSelection";
import { getReconciledTracks } from "../collection/collectionStore";
import {
  createTrackSelectSession,
  getActiveCollectionState,
  trackSelectReducer,
} from "./trackSelectSession";

type TrackSelectStateOptions = {
  compiledCollections: CompiledTrackCollections;
  tracks: TrackStore["tracks"];
  registry: TrackStore["registry"];
  setTracks: TrackStore["setTracks"];
  defaultTrackIds?: readonly string[];
  onCommittedTrackIds?: (trackIds: readonly string[]) => void;
  maxTracks: number;
  onClose: () => void;
  resolveTrackInteraction?: TrackSelectInteractionResolver;
};

export type TrackSelectState = ReturnType<typeof useTrackSelectState>;

export function useTrackSelectState({
  compiledCollections,
  tracks,
  registry,
  setTracks,
  defaultTrackIds,
  onCommittedTrackIds,
  maxTracks,
  onClose,
  resolveTrackInteraction,
}: TrackSelectStateOptions) {
  const [session, dispatch] = useReducer(
    trackSelectReducer,
    { compiledCollections, tracks },
    createTrackSelectSession,
  );
  const { selectedTrackIds } = session;
  const selectedByCollection = useMemo(
    () => createSelectionByCollection(compiledCollections, selectedTrackIds),
    [compiledCollections, selectedTrackIds],
  );

  function submitSelection() {
    dispatch({ type: "submitStarted" });

    let nextTracks: TrackStore["tracks"];
    try {
      nextTracks = getReconciledTracks({
        compiledCollections,
        tracks,
        selectedTrackIds,
        registry,
        maxTracks,
        resolveTrackInteraction,
      });
    } catch (error) {
      dispatch({ type: "submitFailed", error: getErrorMessage(error) });
      return;
    }

    const result = setTracks(nextTracks);
    if (!result.ok) {
      dispatch({ type: "submitFailed", error: result.error });
      return;
    }

    try {
      onCommittedTrackIds?.([...selectedTrackIds]);
    } finally {
      onClose();
    }
  }

  return {
    state: {
      collections: compiledCollections.records,
      ...getActiveCollectionState(session, compiledCollections),
      groupingByCollection: session.groupingByCollection,
      selectedByCollection,
      selectedTrackCount: selectedTrackIds.length,
      limitDialogOpen: session.limitDialogOpen,
      submitError: session.submitError,
    },
    actions: {
      selectCollection: (collectionId: string) =>
        dispatch({ type: "collectionSelected", collectionId }),
      backToCollections: () => dispatch({ type: "backToCollections" }),
      setGrouping: (grouping: string[]) =>
        dispatch({ type: "groupingChanged", compiledCollections, grouping }),
      selectActiveCollectionTracks: (selectedIds: Set<string>) =>
        dispatch({ type: "selectionChanged", compiledCollections, selectedIds, maxTracks }),
      removeSelectedTrackIds: (trackIds: string[]) => dispatch({ type: "tracksRemoved", trackIds }),
      clearDraftSelection: () => dispatch({ type: "selectionCleared", compiledCollections }),
      resetDraftSelection: () => dispatch({ type: "reset", defaultTrackIds }),
      submitSelection,
      cancel: onClose,
      closeLimitDialog: () => dispatch({ type: "limitDismissed" }),
    },
    meta: {
      maxTracks,
    },
  };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown Track Select error";
}
