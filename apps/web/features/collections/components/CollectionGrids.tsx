"use client";

import InboxOutlined from "@mui/icons-material/InboxOutlined";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import StarOutline from "@mui/icons-material/StarOutline";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import {
  DataGridPremium,
  type GridColDef,
  type GridSlotsComponentsProps,
} from "@mui/x-data-grid-premium";
import { useId, useState } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { MoreActionsButton } from "../../../shared/ui/MoreActionsButton";
import type { LibraryCollection } from "../library";
import type { BuiltIn, Collection } from "../schema";
import type { GridApiRef } from "./TrackTable";

// Comfortable rows, no footer, and nothing to select. Column menus sort and filter; pinning,
// grouping, aggregation, and pivoting stay off.
const gridProps = {
  density: "standard",
  disableRowSelectionOnClick: true,
  disableColumnPinning: true,
  disableRowGrouping: true,
  disableAggregation: true,
  disablePivoting: true,
  hideFooter: true,
  sx: { border: 0 },
} as const;

/**
 * The grid's panels open below the page's buttons for them, `panelAnchor`, whichever way they are
 * opened. Its column menus leave out hiding and managing columns, as the page has no Columns
 * button to show a hidden column again.
 */
const gridSlotProps = (panelAnchor: HTMLElement | null): GridSlotsComponentsProps => ({
  columnMenu: { slots: { columnMenuColumnsItem: null } },
  panel: { target: panelAnchor },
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

const builtInIcons = { customTracks: InboxOutlined, defaultTracks: StarOutline };

/**
 * A collection's icon: an inbox for My custom tracks, a star for Default tracks, else layers,
 * outlined when empty.
 */
export function CollectionIcon({ builtIn, count }: { builtIn: BuiltIn | null; count: number }) {
  const Icon = builtIn ? builtInIcons[builtIn] : count > 0 ? Layers : LayersOutlined;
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
  builtIn,
  count,
  onOpen,
}: {
  name: string;
  builtIn: BuiltIn | null;
  count: number;
  onOpen: () => void;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
      <CollectionIcon builtIn={builtIn} count={count} />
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

type CollectionGridProps = {
  apiRef: GridApiRef;
  panelAnchor: HTMLElement | null;
  collections: readonly Collection[];
  onOpen: (collection: Collection) => void;
  onRename: (collection: Collection) => void;
  onDelete: (collection: Collection) => void;
  empty: string;
};

/** The user's collections, each opened by its name, with how many tracks it holds. */
export function CollectionGrid({
  apiRef,
  panelAnchor,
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
          builtIn={row.builtIn}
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
      valueOptions: ["Collection", "Built-in"],
      valueGetter: (_, row) => (row.builtIn ? "Built-in" : "Collection"),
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
      // The built-in collections can't be renamed or deleted, so they have no menu.
      renderCell: ({ row }) =>
        row.builtIn ? null : (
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
        slotProps={gridSlotProps(panelAnchor)}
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
  panelAnchor: HTMLElement | null;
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
  panelAnchor,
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
          builtIn={null}
          count={row.trackCount}
          onOpen={() => onOpen(row)}
        />
      ),
    },
  ];
  if (showGroup)
    columns.push({
      field: "group",
      headerName: "Group",
      flex: 1,
      minWidth: 120,
      type: "singleSelect",
      valueOptions: valuesOf(collections, ({ group }) => group.name),
      valueGetter: (_, row) => row.group.name,
    });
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
      slotProps={gridSlotProps(panelAnchor)}
      aria-label="Library collections"
      rows={collections}
      columns={columns}
      localeText={{ noRowsLabel: empty }}
    />
  );
}
