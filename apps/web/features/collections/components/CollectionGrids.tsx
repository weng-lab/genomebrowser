"use client";

import InboxOutlined from "@mui/icons-material/InboxOutlined";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { DataGridPremium, GRID_CHECKBOX_SELECTION_COL_DEF } from "@mui/x-data-grid-premium";
import type {
  GridColDef,
  GridRowSelectionModel,
  GridSlotsComponentsProps,
  useGridApiRef,
} from "@mui/x-data-grid-premium";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { MoreActionsButton } from "../../../shared/ui/MoreActionsButton";
import { useCollections } from "../CollectionsProvider";
import type { LibraryCollection } from "../library";
import type { Collection } from "../schema";
import type { TrackRow } from "../views";
import { TrackMenu } from "./TrackMenus";
import type { TrackActions } from "./TrackMenus";

/** The grid the page's header controls, such as its Filter button. */
export type GridApiRef = ReturnType<typeof useGridApiRef>;

/** The column header row's height, which the selection bar covers exactly. */
const headerHeight = 56;

// Comfortable rows, no footer, and selection by checkbox only. Column menus sort and filter;
// pinning, grouping, aggregation, and pivoting stay off.
const gridProps = {
  density: "standard",
  columnHeaderHeight: headerHeight,
  disableRowSelectionOnClick: true,
  disableColumnPinning: true,
  disableAggregation: true,
  disablePivoting: true,
  disableRowGrouping: true,
  hideFooter: true,
  sx: { border: 0 },
} as const;

/**
 * Column menus without the hide and manage columns items, as there is no other way to show a
 * hidden column again. The filter panel opens below the page's Filter button, `filterAnchor`,
 * whichever way it is opened.
 */
const gridSlotProps = (filterAnchor: HTMLElement | null): GridSlotsComponentsProps => ({
  columnMenu: { slots: { columnMenuColumnsItem: null } },
  panel: { target: filterAnchor },
});

const actionsColumn = {
  field: "actions",
  headerName: "",
  width: 64,
  sortable: false,
  resizable: false,
  filterable: false,
  disableColumnMenu: true,
  display: "flex",
  align: "center",
} as const;

/** The distinct values of a column, in order, for a single-select column's filter. */
const valuesOf = <Row,>(rows: readonly Row[], value: (row: Row) => string) =>
  [...new Set(rows.map(value))].toSorted((a, b) => a.localeCompare(b));

type TrackGridProps = {
  apiRef: GridApiRef;
  filterAnchor: HTMLElement | null;
  rows: TrackRow[];
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  /**
   * What to do with the selected rows, shown in place of the column headers while any are
   * selected, so the rows never move.
   */
  selectionBar: ReactNode;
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
export function TrackGrid({
  apiRef,
  filterAnchor,
  rows,
  selected,
  onSelect,
  selectionBar,
  sourceId,
  actions,
  empty,
}: TrackGridProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ row: TrackRow; anchor: HTMLElement }>();
  const menuId = useId();
  const columns: GridColDef<TrackRow>[] = [
    { field: "title", headerName: "Name", flex: 2, minWidth: 220 },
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
  if (signedIn) {
    columns.push({
      ...actionsColumn,
      renderCell: ({ row }) => (
        <MoreActionsButton
          label={`Actions for track ${row.title}`}
          popup="menu"
          controls={menu?.row.id === row.id ? menuId : undefined}
          onClick={(event) => setMenu({ row, anchor: event.currentTarget })}
        />
      ),
    });
  }
  return (
    <Box
      sx={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        flexGrow: 1,
        minHeight: 0,
      }}
    >
      {selectionBar && (
        // Over the column headers beside the select-all checkbox, which stays usable, and above
        // the bottom border, which stays visible.
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: GRID_CHECKBOX_SELECTION_COL_DEF.width,
            right: 0,
            height: headerHeight - 1,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            bgcolor: "background.default",
          }}
        >
          {selectionBar}
        </Box>
      )}
      <DataGridPremium
        {...gridProps}
        apiRef={apiRef}
        slotProps={gridSlotProps(filterAnchor)}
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
          id={menuId}
          anchor={menu.anchor}
          row={menu.row}
          sourceId={sourceId}
          actions={actions}
          onClose={() => setMenu(undefined)}
        />
      )}
    </Box>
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

/**
 * A collection's icon and name, which opens it. The ellipsis goes on a span inside the button: a
 * button that clips its own overflow lays out shorter than its line and cuts off descenders.
 */
function CollectionName({
  name,
  isDefault,
  count,
  onOpen,
}: {
  name: string;
  isDefault: boolean;
  count: number;
  onOpen: () => void;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <CollectionIcon isDefault={isDefault} count={count} />
      <Link
        component="button"
        underline="hover"
        color="inherit"
        onClick={onOpen}
        sx={{ display: "flex", minWidth: 0 }}
      >
        <Typography component="span" variant="inherit" noWrap>
          {name}
        </Typography>
      </Link>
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
  apiRef: GridApiRef;
  filterAnchor: HTMLElement | null;
  collections: readonly Collection[];
  onOpen: (collection: Collection) => void;
  onRename: (collection: Collection) => void;
  onDelete: (collection: Collection) => void;
  empty: string;
};

/** The user's collections, each opened by its name, with how many tracks it holds. */
export function CollectionGrid({
  apiRef,
  filterAnchor,
  collections,
  onOpen,
  onRename,
  onDelete,
  empty,
}: CollectionGridProps) {
  const [menu, setMenu] = useState<{ collection: Collection; anchor: HTMLElement }>();
  const menuId = useId();
  const close = () => setMenu(undefined);
  const columns: GridColDef<Collection>[] = [
    {
      field: "name",
      headerName: "Name",
      flex: 2,
      minWidth: 220,
      display: "flex",
      renderCell: ({ row }) => (
        <CollectionName
          name={row.name}
          isDefault={row.isDefault}
          count={row.tracks.length}
          onOpen={() => onOpen(row)}
        />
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
        <MoreActionsButton
          label={`Actions for collection ${row.name}`}
          popup="menu"
          controls={menu?.collection.id === row.id ? menuId : undefined}
          onClick={(event) => setMenu({ collection: row, anchor: event.currentTarget })}
        />
      ),
    },
  ];
  return (
    <>
      <DataGridPremium
        {...gridProps}
        apiRef={apiRef}
        slotProps={gridSlotProps(filterAnchor)}
        aria-label="Collections"
        rows={collections}
        columns={columns}
        localeText={{ noRowsLabel: empty }}
      />
      <MenuSurface
        id={menuId}
        anchor={menu?.anchor ?? null}
        open={menu !== undefined}
        onClose={close}
        label={menu && `Actions for collection ${menu.collection.name}`}
      >
        <MenuAction label="Rename" onClick={() => menu && onRename(menu.collection)} />
        <MenuAction
          tone="danger"
          label="Delete collection"
          onClick={() => menu && onDelete(menu.collection)}
        />
      </MenuSurface>
    </>
  );
}

type LibraryGridProps = {
  apiRef: GridApiRef;
  filterAnchor: HTMLElement | null;
  collections: readonly LibraryCollection[];
  /** Whether to show each collection's group, as the whole Library does. */
  showGroup: boolean;
  onOpen: (collection: LibraryCollection) => void;
  empty: string;
};

/**
 * Library collections, each opened by its name, with what it holds and how many tracks. They are
 * read-only, so there is nothing to select or act on.
 */
export function LibraryGrid({
  apiRef,
  filterAnchor,
  collections,
  showGroup,
  onOpen,
  empty,
}: LibraryGridProps) {
  const columns: GridColDef<LibraryCollection>[] = [
    {
      field: "name",
      headerName: "Name",
      flex: 2,
      minWidth: 220,
      display: "flex",
      renderCell: ({ row }) => (
        <CollectionName
          name={row.name}
          isDefault={false}
          count={row.trackCount}
          onOpen={() => onOpen(row)}
        />
      ),
    },
  ];
  if (showGroup) {
    columns.push({
      field: "group",
      headerName: "Group",
      flex: 1,
      minWidth: 120,
      type: "singleSelect",
      valueOptions: valuesOf(collections, ({ group }) => group.name),
      valueGetter: (_, row) => row.group.name,
    });
  }
  columns.push(
    { field: "description", headerName: "Description", flex: 3, minWidth: 240 },
    {
      field: "trackCount",
      headerName: "Tracks",
      flex: 1,
      minWidth: 100,
      type: "number",
      align: "left",
      headerAlign: "left",
    },
  );
  return (
    <DataGridPremium
      {...gridProps}
      apiRef={apiRef}
      slotProps={gridSlotProps(filterAnchor)}
      aria-label="Library collections"
      rows={collections}
      columns={columns}
      localeText={{ noRowsLabel: empty }}
    />
  );
}
