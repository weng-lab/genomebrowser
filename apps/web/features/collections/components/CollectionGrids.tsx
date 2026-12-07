"use client";

import InboxOutlined from "@mui/icons-material/InboxOutlined";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import MoreVert from "@mui/icons-material/MoreVert";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import {
  DataGridPremium,
  type GridColDef,
  type GridRowSelectionModel,
} from "@mui/x-data-grid-premium";
import { useState } from "react";
import { useCollections } from "../CollectionsProvider";
import type { Collection } from "../schema";
import type { TrackRow } from "../views";
import { TrackMenu, type TrackActions } from "./TrackMenus";

// Comfortable rows, no footer, and selection by checkbox only. Column menus sort, filter, and
// hide columns; grouping, aggregation, and pivoting stay off.
const gridProps = {
  density: "standard",
  disableRowSelectionOnClick: true,
  disableAggregation: true,
  disablePivoting: true,
  disableRowGrouping: true,
  hideFooter: true,
  sx: { border: 0, bgcolor: "background.default" },
} as const;

const actionsColumn = {
  field: "actions",
  headerName: "",
  width: 64,
  sortable: false,
  resizable: false,
  filterable: false,
  hideable: false,
  disableColumnMenu: true,
  display: "flex",
  align: "center",
} as const;

/** The distinct values of a column, in order, for a single-select column's filter. */
const valuesOf = <Row,>(rows: readonly Row[], value: (row: Row) => string) =>
  [...new Set(rows.map(value))].toSorted((a, b) => a.localeCompare(b));

type TrackGridProps = {
  rows: TrackRow[];
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  /** The user's collection the tracks are in; the Library's tracks have none. */
  sourceId: string | undefined;
  actions: TrackActions;
  empty: string;
};

/**
 * Tracks with their type, file, and source, to select and act on, one or many at a time, and to
 * sort and filter from the column menus. Signed out, there is nothing to act with, so they are
 * only listed.
 */
export function TrackGrid({ rows, selected, onSelect, sourceId, actions, empty }: TrackGridProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ row: TrackRow; anchor: HTMLElement }>();
  const columns: GridColDef<TrackRow>[] = [
    { field: "title", headerName: "Name", flex: 2, minWidth: 220, hideable: false },
    {
      field: "kind",
      headerName: "Type",
      flex: 1,
      minWidth: 140,
      type: "singleSelect",
      valueOptions: valuesOf(rows, ({ kind }) => kind),
    },
    {
      field: "fileType",
      headerName: "File type",
      flex: 1,
      minWidth: 120,
      type: "singleSelect",
      valueOptions: valuesOf(rows, ({ fileType }) => fileType),
    },
    { field: "source", headerName: "Source", flex: 1, minWidth: 110 },
  ];
  if (signedIn)
    columns.push({
      ...actionsColumn,
      renderCell: ({ row }) => (
        <IconButton
          size="small"
          aria-label={`Actions for track ${row.title}`}
          onClick={(event) => setMenu({ row, anchor: event.currentTarget })}
        >
          <MoreVert fontSize="small" />
        </IconButton>
      ),
    });
  return (
    <>
      <DataGridPremium
        {...gridProps}
        aria-label="Tracks"
        rows={rows}
        columns={columns}
        checkboxSelection={signedIn}
        rowSelectionModel={{ type: "include", ids: new Set(selected) }}
        onRowSelectionModelChange={(model) => onSelect(selectedIds(model, rows))}
        // Rows a filter hides would stay selected, and actions would take them unseen.
        onFilterModelChange={() => onSelect([])}
        localeText={{ noRowsLabel: empty }}
      />
      {menu && (
        <TrackMenu
          anchor={menu.anchor}
          row={menu.row}
          sourceId={sourceId}
          actions={actions}
          onClose={() => setMenu(undefined)}
        />
      )}
    </>
  );
}

/** A collection's icon: an inbox for the default collection, else layers, outlined when empty. */
export function CollectionIcon({ isDefault, count }: { isDefault: boolean; count: number }) {
  const Icon = isDefault ? InboxOutlined : count > 0 ? Layers : LayersOutlined;
  return (
    <Box sx={{ display: "flex", color: "primary.dark" }}>
      <Icon fontSize="small" />
    </Box>
  );
}

/** The rows a selection model names, in row order. */
function selectedIds(model: GridRowSelectionModel, rows: readonly { id: string }[]) {
  return rows
    .filter(({ id }) => (model.type === "include" ? model.ids.has(id) : !model.ids.has(id)))
    .map(({ id }) => id);
}

type CollectionGridProps = {
  collections: readonly Collection[];
  onOpen: (collection: Collection) => void;
  onRename: (collection: Collection) => void;
  onDelete: (collection: Collection) => void;
  empty: string;
};

/** The user's collections, each opened by its name, with how many tracks it holds. */
export function CollectionGrid({
  collections,
  onOpen,
  onRename,
  onDelete,
  empty,
}: CollectionGridProps) {
  const [menu, setMenu] = useState<{ collection: Collection; anchor: HTMLElement }>();
  const close = () => setMenu(undefined);
  const columns: GridColDef<Collection>[] = [
    {
      field: "name",
      headerName: "Name",
      flex: 2,
      minWidth: 220,
      hideable: false,
      display: "flex",
      renderCell: ({ row }) => (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
          <CollectionIcon isDefault={row.isDefault} count={row.tracks.length} />
          <Link
            component="button"
            underline="hover"
            color="inherit"
            noWrap
            onClick={() => onOpen(row)}
          >
            {row.name}
          </Link>
        </Box>
      ),
    },
    {
      field: "type",
      headerName: "Type",
      flex: 1,
      minWidth: 160,
      type: "singleSelect",
      valueOptions: ["Collection", "Default collection"],
      valueGetter: (_, row) => (row.isDefault ? "Default collection" : "Collection"),
    },
    {
      field: "tracks",
      headerName: "Tracks",
      flex: 1,
      minWidth: 100,
      type: "number",
      align: "left",
      headerAlign: "left",
      valueGetter: (_, row) => row.tracks.length,
    },
    {
      ...actionsColumn,
      renderCell: ({ row }) => (
        <IconButton
          size="small"
          aria-label={`Actions for collection ${row.name}`}
          onClick={(event) => setMenu({ collection: row, anchor: event.currentTarget })}
        >
          <MoreVert fontSize="small" />
        </IconButton>
      ),
    },
  ];
  return (
    <>
      <DataGridPremium
        {...gridProps}
        aria-label="Collections"
        rows={collections}
        columns={columns}
        localeText={{ noRowsLabel: empty }}
      />
      <Menu anchorEl={menu?.anchor ?? null} open={menu !== undefined} onClose={close}>
        <MenuItem
          onClick={() => {
            close();
            if (menu) onRename(menu.collection);
          }}
        >
          Rename
        </MenuItem>
        <MenuItem
          sx={{ color: "error.main" }}
          onClick={() => {
            close();
            if (menu) onDelete(menu.collection);
          }}
        >
          Delete collection
        </MenuItem>
      </Menu>
    </>
  );
}
