"use client";

import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import CheckCircle from "@mui/icons-material/CheckCircle";
import InboxOutlined from "@mui/icons-material/InboxOutlined";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import {
  DataGridPremium,
  GRID_CHECKBOX_SELECTION_COL_DEF,
  type GridColDef,
  type GridColumnVisibilityModel,
  type GridRowSelectionModel,
  type GridSlotsComponentsProps,
  type useGridApiRef,
} from "@mui/x-data-grid-premium";
import { useId, useMemo, useState, type ReactNode } from "react";
import { MenuAction, MenuSurface } from "../../../shared/ui/ActionMenu";
import { IconButton } from "../../../shared/ui/IconButton";
import { MoreActionsButton } from "../../../shared/ui/MoreActionsButton";
import { useCollections } from "../CollectionsProvider";
import type { LibraryCollection } from "../library";
import type { Collection } from "../schema";
import { addLabel, type SessionTracks } from "../sessionTracks";
import { useFilteredKinds } from "../useFilteredKinds";
import {
  columnKind,
  metadataColumns,
  metadataValue,
  shortTrackLabels,
  type MetadataColumn,
  type MetadataKind,
  type TrackRow,
} from "../views";
import { TrackMenu, type TrackActions } from "./TrackMenus";

/** The grid the page's header controls, such as its Filter button. */
export type GridApiRef = ReturnType<typeof useGridApiRef>;

/** The column header row's height, which the selection bar covers exactly. */
const headerHeight = 56;

// Comfortable rows, no footer, and selection by checkbox only. Column menus sort and filter;
// pinning, aggregation, and pivoting stay off. Only tracks group.
const gridProps = {
  density: "standard",
  columnHeaderHeight: headerHeight,
  disableRowSelectionOnClick: true,
  disableColumnPinning: true,
  disableAggregation: true,
  disablePivoting: true,
  hideFooter: true,
  sx: { border: 0 },
} as const;

/**
 * The grid's panels open below the page's buttons for them, `panelAnchor`, whichever way they are
 * opened. A grid with the page's Columns button gives its `grouping`, which the Columns panel
 * leaves out. A grid without one leaves the hide and manage columns items out of its column
 * menus, as there would be no way to show a hidden column again.
 */
const gridSlotProps = (
  panelAnchor: HTMLElement | null,
  grouping?: readonly string[],
): GridSlotsComponentsProps => ({
  ...(grouping
    ? { columnsManagement: { getTogglableColumns: togglableColumns(grouping) } }
    : { columnMenu: { slots: { columnMenuColumnsItem: null } } }),
  panel: { target: panelAnchor },
});

/**
 * The columns the Columns panel lists: a track's details, not its name, checkbox, or menu, nor the
 * columns `grouping` uses, which stay hidden while their values label the groups.
 */
function togglableColumns(grouping: readonly string[]) {
  const grouped = new Set(grouping);
  return (columns: readonly GridColDef[]) =>
    columns
      .filter(
        ({ field, hideable }) =>
          hideable !== false &&
          field !== GRID_CHECKBOX_SELECTION_COL_DEF.field &&
          field !== actionsColumn.field &&
          !grouped.has(field),
      )
      .map(({ field }) => field);
}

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

/**
 * Whether the open session shows each track's file: a check that removes it from the session, or
 * a button that adds it. It sorts and filters as yes or no. Changes to the session change no
 * selection, filter, or grouping.
 */
function inSessionColumn(
  session: SessionTracks,
  onRemove: (rows: TrackRow[]) => void,
): GridColDef<TrackRow> {
  // A track not in the session adds one; the label says why when it can't.
  const blocked = addLabel({ ...session.planAdd([]), adding: 1 }, session.locked);
  return {
    field: "inSession",
    headerName: "In session",
    type: "boolean",
    width: 110,
    display: "flex",
    align: "center",
    headerAlign: "center",
    renderCell: ({ row, rowNode }) => {
      if (rowNode.type !== "leaf") return null;
      if (row.inSession)
        return (
          <IconButton
            size="small"
            tone="primary"
            label={session.locked ? blocked.label : `Remove ${row.title} from the session`}
            disabled={session.locked}
            onClick={() => onRemove([row])}
          >
            <CheckCircle fontSize="small" />
          </IconButton>
        );
      return (
        <IconButton
          size="small"
          label={blocked.disabled ? blocked.label : `Add ${row.title} to the session`}
          disabled={blocked.disabled}
          onClick={() => session.add([row])}
        >
          <AddCircleOutline fontSize="small" />
        </IconButton>
      );
    },
  };
}

/** The track grid's columns pinned at the right, where it has them. */
const pinnedRight = { right: ["inSession", actionsColumn.field] };

/** The distinct values of a column, in order, for a single-select column's filter. */
const valuesOf = <Row,>(rows: readonly Row[], value: (row: Row) => string) =>
  [...new Set(rows.map(value))].toSorted((a, b) => a.localeCompare(b));

/** A metadata field's column, named apart from the grid's own columns. */
const metadataField = (name: string) => `metadata:${name}`;

/** A column for a metadata field, blank where a track lacks it. */
function metadataColumn({ name, type, values }: MetadataColumn): GridColDef<TrackRow> {
  const column = { field: metadataField(name), headerName: name, flex: 1, minWidth: 120 };
  // The grid asks group rows too, which have no track.
  const value = (row: Partial<TrackRow>) =>
    row.entry ? metadataValue(row.entry, name) : undefined;
  if (type === "number")
    return {
      ...column,
      type: "number",
      align: "left",
      headerAlign: "left",
      valueGetter: (_, row) => value(row),
    };
  return {
    ...column,
    ...(values && { type: "singleSelect", valueOptions: values }),
    valueGetter: (_, row) => {
      const text = value(row);
      return text === undefined ? undefined : String(text);
    },
  };
}

/**
 * Column choices kept across a regroup from `grouping`, with the columns it grouped by shown
 * again; the columns still grouped stay hidden whatever was chosen.
 */
function regroupColumns(
  chosen: GridColumnVisibilityModel,
  grouping: readonly string[],
): GridColumnVisibilityModel {
  return { ...chosen, ...Object.fromEntries(grouping.map((field) => [field, true])) };
}

/** The grid's remove for no session, the same every render, so its columns stay put. */
const removeNothing = () => {};

type TrackGridProps = {
  apiRef: GridApiRef;
  panelAnchor: HTMLElement | null;
  /**
   * All of the view's tracks, which the columns and their filters describe, so they stay put
   * while a search hides some.
   */
  tracks: readonly TrackRow[];
  /** The tracks the search shows. */
  rows: TrackRow[];
  /**
   * The metadata fields that group the tracks when the grid opens, outermost first. Only read
   * then, so key the grid by it.
   */
  initialGrouping: readonly string[];
  groupedTrackLabel?: string;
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
  /**
   * Adding to and removing from the open session, or undefined while none is open. With a session,
   * the In session column, pinned at the right, shows which rows it has, from the rows'
   * `inSession`, and adds or removes each; the row menus do too.
   */
  session?: SessionTracks;
  /** Remove rows from the session, asking first when one of their files has several tracks. */
  onRemoveFromSession?: (rows: TrackRow[]) => void;
  empty: string;
};

/**
 * Tracks with whether the open session has them, their type, file, and metadata, to
 * select and act on, one or many at a time, and to sort, filter, and group from the column menus.
 * A group's checkbox selects its tracks. Signed out, there is nothing to act with, so they are
 * only listed.
 */
export function TrackGrid({
  apiRef,
  panelAnchor,
  tracks,
  rows,
  initialGrouping,
  groupedTrackLabel,
  selected,
  onSelect,
  selectionBar,
  sourceId,
  actions,
  session,
  onRemoveFromSession = removeNothing,
  empty,
}: TrackGridProps) {
  const signedIn = useCollections((state) => state.status !== "signed-out");
  const [menu, setMenu] = useState<{ row: TrackRow; anchor: HTMLElement }>();
  const menuId = useId();
  const [grouping, setGrouping] = useState(() => initialGrouping.map(metadataField));
  const labels = shortTrackLabels(initialGrouping, groupedTrackLabel);
  const leafField =
    labels && grouping.length === 1 && grouping[0] === metadataField(labels.groupBy)
      ? metadataField(labels.labelBy)
      : "title";
  // The columns someone showed or hid, over the grouped ones, which start hidden.
  const [chosenColumns, setChosenColumns] = useState<GridColumnVisibilityModel>({});
  // A user's collection keeps its tracks as the database stores them, which loses the order of
  // their metadata fields, so its columns go A–Z. Library files keep the order they were written in.
  const [filteredKinds, followFilters] = useFilteredKinds<MetadataKind>();
  const fields = useMemo(
    () =>
      metadataColumns(tracks, {
        alphabetical: sourceId !== undefined,
        kept: (name) => filteredKinds.get(metadataField(name)),
      }),
    [tracks, sourceId, filteredKinds],
  );
  const menuRow = menu?.row.id;
  // Built again only when what they show changes, as the grid processes every column again for
  // new ones. Only the In session column and the row menus pin, at the right, out of the way of
  // the checkboxes; the column menus offer no pinning.
  const columns = useMemo(() => {
    const columns: GridColDef<TrackRow>[] = [
      { field: "title", headerName: "Name", flex: 2, minWidth: 220, hideable: false },
      ...(session ? [inSessionColumn(session, onRemoveFromSession)] : []),
      {
        field: "kind",
        headerName: "Type",
        flex: 1,
        minWidth: 140,
        type: "singleSelect",
        valueOptions: valuesOf(tracks, ({ kind }) => kind),
      },
      {
        field: "fileType",
        headerName: "File type",
        flex: 1,
        minWidth: 120,
        type: "singleSelect",
        valueOptions: valuesOf(tracks, ({ fileType }) => fileType),
      },
    ];
    columns.push(...fields.map(metadataColumn));
    if (signedIn)
      columns.push({
        ...actionsColumn,
        renderCell: ({ row, rowNode }) =>
          rowNode.type === "leaf" && (
            <MoreActionsButton
              label={`Actions for track ${row.title}`}
              popup="menu"
              controls={menuRow === row.id ? menuId : undefined}
              onClick={(event) => setMenu({ row, anchor: event.currentTarget })}
            />
          ),
      });
    return columns.map((column) => ({ ...column, pinnable: false }));
  }, [session, onRemoveFromSession, tracks, fields, signedIn, menuRow, menuId]);
  // The grid's own selection, which adds the groups whose tracks are all selected, so their
  // checkboxes show it. It stands while it selects the page's tracks. Otherwise, as when the page
  // clears the selection or the grid regroups, the grid gets the tracks and adds the groups again.
  const [gridSelection, setGridSelection] = useState<{
    model: GridRowSelectionModel;
    tracks: readonly string[];
  }>();
  const tracksModel = useMemo<GridRowSelectionModel>(
    () => ({ type: "include", ids: new Set(selected) }),
    [selected],
  );
  const selectionModel =
    gridSelection && sameIds(gridSelection.tracks, selected) ? gridSelection.model : tracksModel;
  // Only a change of tracks goes to the page, or adding groups would answer it every time.
  const select = (ids: string[]) => {
    if (!sameIds(ids, selected)) onSelect(ids);
  };
  const columnVisibilityModel = useMemo(
    () => ({
      ...(leafField !== "title" && { [leafField]: false }),
      ...chosenColumns,
      // The grouped columns' values label the groups, and the grouping column names each track.
      ...Object.fromEntries(grouping.map((field) => [field, false])),
      title: grouping.length === 0,
    }),
    [chosenColumns, grouping, leafField],
  );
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
        // A new grouping gets a new grid, so its filters, sorting, and open groups start over.
        // Regrouping in place lets MUI find a group's tracks in its previous row order, so
        // checking a group can select tracks nobody chose.
        key={JSON.stringify(grouping)}
        apiRef={apiRef}
        slotProps={gridSlotProps(panelAnchor, grouping)}
        aria-label="Tracks"
        rows={rows}
        columns={columns}
        disableColumnPinning={false}
        pinnedColumns={pinnedRight}
        rowGroupingModel={grouping}
        onRowGroupingModelChange={(next) => {
          setChosenColumns((chosen) => regroupColumns(chosen, grouping));
          setGridSelection(undefined);
          followFilters({ items: [] }, () => undefined);
          setGrouping(next);
        }}
        groupingColDef={{
          leafField,
          flex: 2,
          minWidth: 260,
          hideable: false,
          pinnable: false,
        }}
        // A dragged column would go back on the next regroup, which starts the grid over.
        disableColumnReorder
        columnVisibilityModel={columnVisibilityModel}
        onColumnVisibilityModelChange={(model) =>
          setChosenColumns((chosen) => {
            // The grid includes the default-hidden leaf when a different column changes.
            if (
              leafField === "title" ||
              model[leafField] !== false ||
              chosen[leafField] !== undefined
            )
              return model;
            const choices = { ...model };
            delete choices[leafField];
            return choices;
          })
        }
        checkboxSelection={signedIn}
        rowSelectionModel={selectionModel}
        onRowSelectionModelChange={(model) => {
          const ids = selectedIds(model, rows);
          setGridSelection({ model, tracks: ids });
          select(ids);
        }}
        // Rows a filter hides would stay selected, and actions would take them unseen.
        onFilterModelChange={(model) => {
          select([]);
          followFilters(model, (column) => {
            const field = fields.find(({ name }) => metadataField(name) === column);
            return field && columnKind(field);
          });
        }}
        // The In session column filters by yes or no.
        localeText={{ noRowsLabel: empty, filterValueTrue: "Yes", filterValueFalse: "No" }}
      />
      {menu && (
        <TrackMenu
          id={menuId}
          anchor={menu.anchor}
          row={menu.row}
          sourceId={sourceId}
          actions={actions}
          session={session}
          onRemoveFromSession={onRemoveFromSession}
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

/** Whether two lists name the same rows. */
function sameIds(a: readonly string[], b: readonly string[]) {
  const named = new Set(b);
  return a.length === b.length && a.every((id) => named.has(id));
}

/** The rows a selection model names, in row order. */
function selectedIds(model: GridRowSelectionModel, rows: readonly { id: string }[]) {
  return rows
    .filter(({ id }) => (model.type === "include" ? model.ids.has(id) : !model.ids.has(id)))
    .map(({ id }) => id);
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
        slotProps={gridSlotProps(panelAnchor)}
        disableRowGrouping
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
        {/* The default collection can't be deleted. */}
        {!menu?.collection.isDefault && (
          <MenuAction
            tone="danger"
            label="Delete collection"
            onClick={() => menu && onDelete(menu.collection)}
          />
        )}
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
          isDefault={false}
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
      disableRowGrouping
      aria-label="Library collections"
      rows={collections}
      columns={columns}
      localeText={{ noRowsLabel: empty }}
    />
  );
}
