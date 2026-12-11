import { createElement } from "react";
import type { GridColDef, GridRenderCellParams } from "@mui/x-data-grid-premium";
import { DataGridCellValue, ValueMarkerCell } from "./CollectionCells";
import type { CollectionGridRow, TrackSelectCollectionRecord } from "./collectionCompilation";

export type TrackSelectColumnOverride = Omit<Partial<GridColDef>, "field">;

export type TrackSelectColumnOverrides = Readonly<
  Record<string, Readonly<Record<string, TrackSelectColumnOverride>>>
>;

export type ValueMarkerConfig = {
  color: string;
};

export type ValueMarkerMap = Readonly<Record<string, string | ValueMarkerConfig>>;

const builtInLabels = new Map([
  ["id", "ID"],
  ["title", "Track"],
]);

type ColumnSource = Pick<TrackSelectCollectionRecord, "id" | "fields">;

/**
 * The grid's columns: the track's ID (hidden) and title, then one column for each metadata
 * field, in the order the tracks first use them. Host overrides apply last.
 */
export function getCollectionColumns(
  collection: ColumnSource,
  columnOverrides?: TrackSelectColumnOverrides,
): GridColDef<CollectionGridRow>[] {
  const collectionOverrides = columnOverrides?.[collection.id];

  return ["id", "title", ...collection.fields].map((field) => {
    const override = collectionOverrides?.[field];

    return {
      ...getColumn(field),
      ...(override?.width !== undefined && override.flex === undefined ? { flex: undefined } : {}),
      ...override,
      field,
    };
  });
}

/** A field's column header, as the grid shows it. */
export function getFieldLabel(
  collectionId: string,
  field: string,
  columnOverrides?: TrackSelectColumnOverrides,
) {
  return columnOverrides?.[collectionId]?.[field]?.headerName ?? builtInLabels.get(field) ?? field;
}

export function withValueMarkers(markers: ValueMarkerMap): TrackSelectColumnOverride {
  const markerConfigs = new Map(
    Object.entries(markers).map(([value, marker]) => [
      value,
      typeof marker === "string" ? { color: marker } : marker,
    ]),
  );

  return {
    renderCell: (params) => {
      const value: unknown = params.formattedValue ?? params.value;
      return createElement(ValueMarkerCell, {
        value,
        marker: markerConfigs.get(markerKey(value)),
      });
    },
  };
}

function getColumn(field: string): GridColDef<CollectionGridRow> {
  return {
    field,
    headerName: builtInLabels.get(field) ?? field,
    flex: 1,
    minWidth: 120,
    // The title labels each track in the grouping column, and IDs are unique.
    groupable: !builtInLabels.has(field),
    renderCell: renderDefaultCell,
  };
}

function renderDefaultCell(params: GridRenderCellParams<CollectionGridRow>) {
  return createElement(DataGridCellValue, { value: params.formattedValue ?? params.value });
}

/** Marker configs are keyed by the cell's text; values without one, such as null, match "". */
function markerKey(value: unknown) {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";
}
