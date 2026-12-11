import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import { DataGridPremium, useGridApiRef } from "@mui/x-data-grid-premium";
import type { GridColumnVisibilityModel, GridRowSelectionModel } from "@mui/x-data-grid-premium";
import { useEffect, useMemo, useState } from "react";
import type { CollectionGridRow, TrackSelectCollectionRecord } from "./collectionCompilation";
import { getCollectionColumns } from "./collectionColumns";
import type { TrackSelectColumnOverrides } from "./collectionColumns";
import { trackSelectPanelHeight } from "../trackSelectConstants";
import { TrackSelectEmptyPanel } from "../trackSelectEmptyPanel";

type CollectionGridProps = Omit<CollectionDataGridProps, "collection"> & {
  collection: TrackSelectCollectionRecord | undefined;
};

type CollectionDataGridProps = {
  collection: TrackSelectCollectionRecord;
  /** Metadata fields that group the rows, outermost first. */
  grouping: string[];
  onGroupingChange: (grouping: string[]) => void;
  selectedIds: Set<string>;
  onSelectionChange: (selectedIds: Set<string>) => void;
  columnOverrides?: TrackSelectColumnOverrides;
};

export function CollectionGrid({ collection, ...props }: CollectionGridProps) {
  if (!collection) {
    return <TrackSelectEmptyPanel>No track collection selected.</TrackSelectEmptyPanel>;
  }

  // A new grouping gets a new grid. Regrouping in place lets MUI derive group selection from
  // its previous row order, which can select tracks nobody chose.
  return (
    <CollectionDataGrid
      key={JSON.stringify([collection.id, props.grouping])}
      collection={collection}
      {...props}
    />
  );
}

function CollectionDataGrid({
  collection,
  grouping,
  onGroupingChange,
  selectedIds,
  onSelectionChange,
  columnOverrides,
}: CollectionDataGridProps) {
  const columns = useMemo(
    () => getCollectionColumns(collection, columnOverrides),
    [collection, columnOverrides],
  );
  const [columnVisibilityModel, setColumnVisibilityModel] = useState(() =>
    getGroupingVisibility(grouping),
  );
  const apiRef = useGridApiRef();
  const [gridSelectionModel, setGridSelectionModel] = useState<GridRowSelectionModel>(() => ({
    type: "include",
    ids: selectedIds,
  }));

  useEffect(() => {
    const nextGridSelectionModel = apiRef.current?.getPropagatedRowSelectionModel({
      type: "include",
      ids: selectedIds,
    });
    if (!nextGridSelectionModel) {
      return;
    }

    // MUI's propagated model includes synthetic group IDs that cannot be derived until its grid API
    // is initialized. This state intentionally adapts the external leaf-only controlled selection.
    // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
    setGridSelectionModel((current) =>
      selectionModelsAreEqual(current, nextGridSelectionModel) ? current : nextGridSelectionModel,
    );
  }, [apiRef, selectedIds]);

  return (
    <Paper sx={{ width: "100%" }}>
      <Box sx={{ height: trackSelectPanelHeight, width: "100%", overflow: "auto" }}>
        <DataGridPremium
          apiRef={apiRef}
          rows={collection.rows}
          columns={columns}
          getRowId={getRowId}
          rowGroupingModel={grouping}
          onRowGroupingModelChange={onGroupingChange}
          groupingColDef={{
            leafField: "title",
            display: "flex",
            minWidth: 300,
            maxWidth: 500,
            flex: 2,
            cellClassName: (params) =>
              params.rowNode.type === "group" ? "track-select-group-title" : "",
          }}
          sx={{
            "& .track-select-group-title": {
              fontWeight: "bold",
            },
          }}
          columnVisibilityModel={columnVisibilityModel}
          onColumnVisibilityModelChange={setColumnVisibilityModel}
          onRowSelectionModelChange={(selection) => {
            // MUI exposes the selected IDs as a Set, but the generic event type
            // does not preserve that shape here.
            const emittedIds = (selection as { ids?: Set<unknown> }).ids ?? new Set();
            const nextSelectedIds = new Set<string>();
            for (const id of emittedIds) {
              if (typeof id === "string" && collection.trackIds.has(id)) {
                nextSelectedIds.add(id);
              }
            }
            if (setsAreEqual(nextSelectedIds, selectedIds)) {
              setGridSelectionModel((current) =>
                selectionModelsAreEqual(current, selection) ? current : selection,
              );
              return;
            }
            onSelectionChange(nextSelectedIds);
          }}
          rowSelectionModel={gridSelectionModel}
          rowSelectionPropagation={{ descendants: true, parents: true }}
          keepNonExistentRowsSelected
          showToolbar
          checkboxSelection
          disableAggregation
          disablePivoting
          disableRowSelectionExcludeModel
          hideFooterSelectedRowCount
          pagination
        />
      </Box>
    </Paper>
  );
}

function getRowId(row: CollectionGridRow) {
  return row.id;
}

function setsAreEqual(left: Set<string>, right: Set<string>) {
  if (left.size !== right.size) {
    return false;
  }
  for (const value of left) {
    if (!right.has(value)) {
      return false;
    }
  }
  return true;
}

function selectionModelsAreEqual(left: GridRowSelectionModel, right: GridRowSelectionModel) {
  if (left.type !== right.type || left.ids.size !== right.ids.size) {
    return false;
  }
  for (const id of left.ids) {
    if (!right.ids.has(id)) {
      return false;
    }
  }
  return true;
}

/**
 * Columns hidden when the grid opens: the ID always; while grouped, the grouped fields, whose
 * values label the group rows, and the title, which labels each track in the grouping column.
 */
function getGroupingVisibility(grouping: readonly string[]): GridColumnVisibilityModel {
  const visibility: GridColumnVisibilityModel = { id: false };
  if (grouping.length === 0) {
    return visibility;
  }

  visibility.title = false;
  for (const field of grouping) {
    visibility[field] = false;
  }
  return visibility;
}
