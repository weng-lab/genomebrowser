import type { CompiledTrackCollections } from "../collection/collectionCompilation";
import { withKnownFields } from "../collection/collectionGrouping";
import {
  clearOrderedSelection,
  createOrderedSelectionFromTracks,
  removeOrderedTrackIds,
  setOrderedCollectionSelection,
} from "../collection/collectionSelection";
import type { CollectionStoreTrack } from "../collection/collectionTypes";

type Session = {
  screen: "collection-list" | "collection-detail";
  activeCollectionId: string;
  groupingByCollection: ReadonlyMap<string, string[]>;
  selectedTrackIds: readonly string[];
  limitDialogOpen: boolean;
  submitError: string | undefined;
};

type Event =
  | { type: "collectionSelected"; collectionId: string }
  | { type: "backToCollections" }
  | { type: "groupingChanged"; compiledCollections: CompiledTrackCollections; grouping: string[] }
  | {
      type: "selectionChanged";
      compiledCollections: CompiledTrackCollections;
      selectedIds: Set<string>;
      maxTracks: number;
    }
  | { type: "selectionCleared"; compiledCollections: CompiledTrackCollections }
  | { type: "tracksRemoved"; trackIds: readonly string[] }
  | { type: "reset"; defaultTrackIds?: readonly string[] }
  | { type: "limitDismissed" }
  | { type: "submitStarted" }
  | { type: "submitFailed"; error: string };

export function createTrackSelectSession({
  compiledCollections,
  tracks,
}: {
  compiledCollections: CompiledTrackCollections;
  tracks: CollectionStoreTrack[];
}): Session {
  const collections = compiledCollections.records;
  return {
    screen: collections.length === 1 ? "collection-detail" : "collection-list",
    activeCollectionId: collections[0]?.id ?? "",
    groupingByCollection: new Map(collections.map(({ id, grouping }) => [id, [...grouping]])),
    selectedTrackIds: createOrderedSelectionFromTracks(compiledCollections, tracks),
    limitDialogOpen: false,
    submitError: undefined,
  };
}

const noGrouping: string[] = [];

// Rendering and queued actions must agree about the active collection and its grouping.
export function getActiveCollectionState(session: Session, collections: CompiledTrackCollections) {
  const activeCollection =
    collections.recordsById.get(session.activeCollectionId) ?? collections.records[0];
  const chosenGrouping = activeCollection && session.groupingByCollection.get(activeCollection.id);
  const activeGrouping = chosenGrouping
    ? withKnownFields(chosenGrouping, activeCollection.fields)
    : noGrouping;
  return {
    screen: getCurrentScreen(session.screen, collections.records.length),
    activeCollection,
    activeGrouping,
  };
}

function getCurrentScreen(screen: Session["screen"], collectionCount: number) {
  if (collectionCount === 0) {
    return "collection-list";
  }
  if (collectionCount === 1) {
    return "collection-detail";
  }
  return screen;
}

function withSelection(session: Session, selectedTrackIds: readonly string[]): Session {
  return { ...session, selectedTrackIds, submitError: undefined };
}

export function trackSelectReducer(session: Session, event: Event): Session {
  switch (event.type) {
    case "collectionSelected":
      return { ...session, activeCollectionId: event.collectionId, screen: "collection-detail" };
    case "backToCollections":
      return { ...session, screen: "collection-list" };
    case "groupingChanged": {
      const { activeCollection } = getActiveCollectionState(session, event.compiledCollections);
      if (!activeCollection) {
        return session;
      }
      const groupingByCollection = new Map(session.groupingByCollection);
      groupingByCollection.set(activeCollection.id, event.grouping);
      return { ...session, groupingByCollection };
    }
    case "selectionChanged": {
      const { activeCollection, activeGrouping } = getActiveCollectionState(
        session,
        event.compiledCollections,
      );
      if (!activeCollection) {
        return session;
      }
      const nextIds = setOrderedCollectionSelection({
        selectedTrackIds: session.selectedTrackIds,
        collection: activeCollection,
        grouping: activeGrouping,
        selectedIds: event.selectedIds,
      });
      // A host can open the picker above the limit. Only block further growth.
      if (nextIds.length > event.maxTracks && nextIds.length > session.selectedTrackIds.length) {
        return { ...session, limitDialogOpen: true };
      }
      return withSelection(session, nextIds);
    }
    case "selectionCleared": {
      const { screen, activeCollection } = getActiveCollectionState(
        session,
        event.compiledCollections,
      );
      const collection = screen === "collection-detail" ? activeCollection : undefined;
      return withSelection(session, clearOrderedSelection(session.selectedTrackIds, collection));
    }
    case "tracksRemoved":
      return withSelection(
        session,
        removeOrderedTrackIds(session.selectedTrackIds, event.trackIds),
      );
    case "reset":
      return withSelection(session, [...(event.defaultTrackIds ?? [])]);
    case "limitDismissed":
      return { ...session, limitDialogOpen: false };
    case "submitStarted":
      return session.submitError === undefined ? session : { ...session, submitError: undefined };
    case "submitFailed":
      return { ...session, submitError: event.error };
  }
}
