import { gridSortedRowIdsSelector, type GridSortModel } from "@mui/x-data-grid-premium";
import { useState } from "react";
import { useCollections } from "./CollectionsProvider";
import type { GridApiRef, TrackTableOrdering } from "./components/TrackTable";

/**
 * The order the table lists its tracks in, by ID, with those in closed groups or filtered out. The
 * grid lists its groups' own rows among them, which name no track.
 */
export function tableOrder(apiRef: GridApiRef) {
  const grid = apiRef.current;
  if (!grid) return [];
  return gridSortedRowIdsSelector(apiRef)
    .filter((id) => grid.getRowNode(id)?.type === "leaf")
    .map(String);
}

/**
 * Putting one of the user's collections in order from its table: by dragging rows, or by making
 * the order the table is sorted in the collection's. `searched` is whether a search hides tracks,
 * which, as a filter does, leaves unclear where a track would go among them.
 */
export function useTableOrdering(
  apiRef: GridApiRef,
  collectionId: string | undefined,
  searched: boolean,
) {
  const reorderTracks = useCollections((state) => state.reorderTracks);
  const saveOrder = useCollections((state) => state.saveOrder);
  const [sortModel, setSortModel] = useState<GridSortModel>([]);
  const [filtered, setFiltered] = useState(false);
  if (!collectionId) return undefined;
  const sorted = sortModel.length > 0;
  const complete = !searched && !filtered;
  const table: TrackTableOrdering = {
    sortModel,
    onSort: setSortModel,
    onFilter: setFiltered,
    movable: complete && !sorted,
    onMove: (ids, to) => void reorderTracks(collectionId, ids, to),
  };
  return {
    table,
    /** Whether the table is sorted, so its order may not be the collection's. */
    sorted,
    /** Whether it shows every track, so its order can become the collection's. */
    complete,
    save() {
      const shown = tableOrder(apiRef);
      setSortModel([]);
      // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
      void saveOrder(collectionId, shown);
    },
  };
}
