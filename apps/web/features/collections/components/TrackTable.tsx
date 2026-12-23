"use client";

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DriveFileRenameOutline from "@mui/icons-material/DriveFileRenameOutline";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import Box from "@mui/material/Box";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import { alpha, type Theme } from "@mui/material/styles";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import {
  DataGridPremium,
  GRID_CHECKBOX_SELECTION_COL_DEF,
  GRID_DETAIL_PANEL_TOGGLE_COL_DEF,
  GRID_DETAIL_PANEL_TOGGLE_FIELD,
  GridColumnMenu,
  gridDimensionsSelector,
  gridFilterActiveItemsSelector,
  useGridApiContext,
  useGridApiRef,
  useGridSelector,
  type GridCellSelectionModel,
  type GridColDef,
  type GridColumnMenuItemProps,
  type GridColumnMenuProps,
  type GridColumnVisibilityModel,
  type GridRowSelectionModel,
  type GridSortModel,
} from "@mui/x-data-grid-premium";
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import type { TrackPlace } from "../schema";
import { cellEdit, type FieldKind, type TableField, type TrackTableRow } from "../tableRows";
import type { RowEdit } from "../trackEdits";
import { useFilteredKinds } from "../useFilteredKinds";
import { shortTrackLabels } from "../views";
import {
  ChannelColorsPopover,
  ColorPopover,
  FieldPopover,
  type ChannelChoice,
  type ColorChoice,
} from "./TrackEditControls";
import {
  actionsField,
  columnField,
  fieldColumn,
  opensClass,
  pencilClass,
  selectClass,
  tableColumns,
  type ColumnKind,
} from "./trackTableColumns";
import {
  dragColumn,
  dragField,
  dragWidth,
  handleClass,
  RowDragContext,
  useRowDrag,
} from "./useRowDrag";

/** The grid a page's own controls act on, such as its Filter button. */
export type GridApiRef = ReturnType<typeof useGridApiRef>;

/** What the table can change. A page that only lists tracks has none of it. */
export type TrackTableEditing = {
  onEdit: (ids: readonly string[], edit: RowEdit) => void;
  /** Adds a field as a column, or returns why it can't be added. */
  onAddField: (name: string, kind: FieldKind) => string | undefined;
  /** Renames a field on every track, or returns why it can't be. */
  onRenameField: (from: string, to: string) => string | undefined;
  /** Removes a field from every track. */
  onRemoveField: (name: string) => void;
  /** What a row's panel shows below it: every setting of its track. */
  renderDetails: (id: string) => ReactNode;
};

/** Putting the tracks in an order that the page keeps. The page holds the sort, to offer saving it. */
export type TrackTableOrdering = {
  sortModel: GridSortModel;
  onSort: (sortModel: GridSortModel) => void;
  /** Hears whether a filter hides rows. */
  onFilter: (filtered: boolean) => void;
  /** Whether the table shows every track in the page's order, so rows can be dragged. */
  movable: boolean;
  /** Puts tracks before another, or at the end. */
  onMove: (ids: readonly string[], to: TrackPlace) => void;
};

type TrackTableProps = {
  /** The table's accessible name. */
  label: string;
  /** The tracks shown. */
  rows: readonly TrackTableRow[];
  /**
   * All of the page's tracks, which the columns and their filters describe, so they stay put while
   * a search hides some. The tracks shown when left out.
   */
  allRows?: readonly TrackTableRow[];
  /** The metadata fields, in column order, including any added that no track has a value for yet. */
  fields: readonly TableField[];
  editing?: TrackTableEditing;
  /** Offers dragging rows into order, unless they're grouped. Goes with `editing`. */
  ordering?: TrackTableOrdering;
  selectable?: boolean;
  selected: readonly string[];
  onSelect: (ids: string[]) => void;
  /**
   * What to do with the selected tracks, shown in place of the column headers, so the rows never
   * move. Left out by a page that shows it elsewhere.
   */
  selectionBar?: ReactNode;
  /** Whether a column says how each track stands. */
  status?: boolean;
  /** The page's own column, pinned at the right before the actions. */
  sessionColumn?: GridColDef<TrackTableRow>;
  /** What the last column, pinned at the right, offers for a track. */
  renderActions?: (row: TrackTableRow) => ReactNode;
  /**
   * The metadata fields that group the tracks when the table opens, outermost first, for a page
   * whose column menus group. Only read then, so key the table by it.
   */
  initialGrouping?: readonly string[];
  /**
   * The metadata field whose values name the tracks, in place of their titles, while they're
   * grouped as the table opened.
   */
  groupedTrackLabel?: string;
  /** The grid, for a page with controls of its own for it. */
  apiRef?: GridApiRef;
  /** What the filter and columns panels open below, such as the page's buttons for them. */
  panelAnchor?: HTMLElement | null;
  /** Shorter rows, as in a dialog. */
  dense?: boolean;
  /** What the table says when it lists nothing. */
  empty: string;
};

type FieldMenuCallbacks = {
  onRename: (name: string, field: string) => void;
  onRemove: (name: string) => void;
};
type FieldMenuItemProps = GridColumnMenuItemProps & FieldMenuCallbacks;

/** A metadata column's own menu items: rename the field, or remove it from every track. */
function FieldMenuItems({ colDef, onClick, onRename, onRemove }: FieldMenuItemProps) {
  const name = columnField(colDef.field);
  if (name === undefined) return null;
  return (
    <>
      <MenuItem
        onClick={(event) => {
          onClick(event);
          onRename(name, colDef.field);
        }}
      >
        <ListItemIcon>
          <DriveFileRenameOutline fontSize="small" />
        </ListItemIcon>
        <ListItemText>Rename field</ListItemText>
      </MenuItem>
      <MenuItem
        onClick={(event) => {
          onClick(event);
          onRemove(name);
        }}
      >
        <ListItemIcon>
          <DeleteOutline fontSize="small" />
        </ListItemIcon>
        <ListItemText>Remove field</ListItemText>
      </MenuItem>
    </>
  );
}

// The grid passes the callbacks from `slotProps.columnMenu`.
function TableColumnMenu(props: GridColumnMenuProps & Partial<FieldMenuCallbacks>) {
  const { onRename, onRemove, ...menu } = props;
  // Only a metadata column of a table that edits has these items. The menu sets off each item with
  // a divider, even one that shows nothing.
  if (!onRename || !onRemove || columnField(menu.colDef.field) === undefined)
    return <GridColumnMenu {...menu} />;
  return (
    <GridColumnMenu
      {...menu}
      slots={{ columnMenuUserItem: FieldMenuItems }}
      slotProps={{ columnMenuUserItem: { displayOrder: 15, onRename, onRemove } }}
    />
  );
}

/**
 * A row's panel, as wide as the table shows, beside the pinned column, and held in view while the
 * columns scroll sideways, as MUI's detail panels otherwise span every column.
 *
 * It draws its row from the table's latest render. The grid keeps the panels it was given, and
 * draws them again a moment after an edit, which would write what a field held before back into it.
 */
function DetailPanel({ id }: { id: string }) {
  const apiRef = useGridApiContext();
  const renderDetails = use(DetailsContext);
  const { viewportInnerSize, rightPinnedWidth } = useGridSelector(apiRef, gridDimensionsSelector);
  return (
    <Box sx={{ position: "sticky", left: 0, width: viewportInnerSize.width - rightPinnedWidth }}>
      {renderDetails(id)}
    </Box>
  );
}

// A row's panel opens from a chevron, set apart from the + that adds a field. The grid sizes it.
type ToggleIconProps = { fontSize?: SvgIconProps["fontSize"]; className?: string };
const ExpandIcon = ({ fontSize, className }: ToggleIconProps) => (
  <KeyboardArrowRight fontSize={fontSize} className={className} />
);
const CollapseIcon = ({ fontSize, className }: ToggleIconProps) => (
  <KeyboardArrowDown fontSize={fontSize} className={className} />
);

const DetailsContext = createContext<TrackTableEditing["renderDetails"]>(() => null);

const detailPanel = ({ row }: { row: TrackTableRow }) => <DetailPanel id={row.id} />;
const detailPanelHeight = () => "auto" as const;

/** Above its rows, the column headers' height, which the selection bar covers. */
const heights = {
  dense: { rowHeight: 40, columnHeaderHeight: 44 },
  standard: { rowHeight: 52, columnHeaderHeight: 56 },
};
/** The width of the column that opens a row's panel, beside the checkboxes unless tracks are grouped. */
const toggleWidth = 50;

/** The columns pinned at the right, where the table has them. */
const pinnedColumns = { right: ["inSession", actionsField] };

/**
 * What comes before the tracks' details in a table whose rows can be dragged. Named here to put the
 * handles first, as the grid puts its own columns before any others.
 */
const leadingColumns = [
  dragColumn,
  GRID_CHECKBOX_SELECTION_COL_DEF,
  GRID_DETAIL_PANEL_TOGGLE_COL_DEF,
] as GridColDef<TrackTableRow>[];

/** The columns that aren't a track's details: its name, and those that act on it. */
const fixedColumns = new Set<string>([
  GRID_CHECKBOX_SELECTION_COL_DEF.field,
  GRID_DETAIL_PANEL_TOGGLE_FIELD,
  actionsField,
]);

/**
 * The columns the Columns panel lists: a track's details, less those `grouping` uses, which stay
 * hidden while their values label the groups.
 */
function togglableColumns(grouping: readonly string[]) {
  const grouped = new Set(grouping);
  return (columns: readonly GridColDef[]) =>
    columns
      .filter(
        ({ field, hideable }) =>
          hideable !== false && !fixedColumns.has(field) && !grouped.has(field),
      )
      .map(({ field }) => field);
}

/** On the table while more than one cell is selected. */
const severalCellsClass = "track-table-several-cells";

function selectsSeveral(cells: GridCellSelectionModel) {
  return Object.values(cells).flatMap((row) => Object.values(row).filter(Boolean)).length > 1;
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

/**
 * Tracks, one per row, to select, sort, filter, and group from the column menus, where the page
 * lets them group; a group's checkbox selects its tracks. The Collections page and the Add custom
 * tracks dialog both show theirs in it.
 *
 * With `editing`, titles, types, displays, heights, and metadata edit in their cells, from a pencil
 * or a dropdown, a double click, or Enter, and a range copied from a spreadsheet can paste into
 * them; the color opens swatches; a row's panel, opened from its chevron, status, or files, holds
 * every other setting. A field's column menu renames or removes it, and the last column's header
 * adds one.
 *
 * With `ordering`, rows drag into another order from a handle at their left, the selected ones
 * together.
 */
export function TrackTable({
  label,
  rows,
  allRows = rows,
  fields: givenFields,
  editing,
  ordering,
  selectable = true,
  selected,
  onSelect,
  selectionBar,
  status = false,
  sessionColumn,
  renderActions,
  initialGrouping,
  groupedTrackLabel,
  apiRef: givenApiRef,
  panelAnchor,
  dense = false,
  empty,
}: TrackTableProps) {
  const ownApiRef = useGridApiRef();
  const apiRef = givenApiRef ?? ownApiRef;
  const [color, setColor] = useState<ColorChoice>();
  const [channels, setChannels] = useState<ChannelChoice>();
  const [adding, setAdding] = useState<HTMLElement>();
  const [renaming, setRenaming] = useState<{ name: string; anchor: HTMLElement }>();
  const channelRow = channels && rows.find(({ id }) => id === channels.id);
  const editable = editing !== undefined;

  const [grouping, setGrouping] = useState(() => (initialGrouping ?? []).map(fieldColumn));
  const draggable = ordering !== undefined && grouping.length === 0;
  const labels = shortTrackLabels(initialGrouping ?? [], groupedTrackLabel);
  const leafField =
    labels && grouping.length === 1 && grouping[0] === fieldColumn(labels.groupBy)
      ? fieldColumn(labels.labelBy)
      : "title";
  const [visibility, setVisibility] = useColumnVisibility(grouping, leafField);
  const [kept, followFilters] = useFilteredKinds<ColumnKind>();
  const fields = useMemo(
    () =>
      givenFields.map((field): TableField => {
        const kind = kept.get(fieldColumn(field.name));
        return kind ? { ...field, kind: kind === "category" ? "text" : kind } : field;
      }),
    [givenFields, kept],
  );
  // The widths columns were dragged to, which new column definitions would otherwise reset.
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  // Built again only when what they show changes, as the grid processes every column again for
  // new ones.
  const columns = useMemo(
    () => [
      ...(draggable ? leadingColumns : []),
      ...tableColumns({
        rows: allRows,
        fields,
        kept,
        editable,
        status,
        session: sessionColumn,
        renderActions,
        setColor,
        setChannels,
        setAdding,
      }).map((column) =>
        widths[column.field] === undefined
          ? column
          : { ...column, width: widths[column.field], flex: 0 },
      ),
    ],
    [draggable, allRows, fields, kept, editable, status, sessionColumn, renderActions, widths],
  );

  const [selectionModel, select, restartSelection] = useGroupSelection(rows, selected, onSelect);
  const onRenameColumn = useCallback(
    (name: string, field: string) => {
      const anchor = apiRef.current?.getColumnHeaderElement(field);
      if (anchor) setRenaming({ name, anchor });
    },
    [apiRef],
  );
  const [severalCells, setSeveralCells] = useState(false);
  const drag = useRowDrag({ apiRef, rows, selected, ordering: draggable ? ordering : undefined });
  const { rowHeight, columnHeaderHeight } = heights[dense ? "dense" : "standard"];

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
        <HeaderCover
          height={columnHeaderHeight}
          handles={draggable}
          toggles={editable && grouping.length === 0}
        >
          {selectionBar}
        </HeaderCover>
      )}
      <DetailsContext value={editing?.renderDetails ?? noDetails}>
        <RowDragContext value={drag.start}>
          <DataGridPremium
            // A new grouping gets a new grid, so its filters, sorting, and open groups start over.
            // Regrouping in place lets MUI find a group's tracks in its previous row order, so
            // checking a group can select tracks nobody chose.
            key={JSON.stringify(grouping)}
            apiRef={apiRef}
            aria-label={label}
            rows={rows}
            columns={columns}
            rowHeight={rowHeight}
            columnHeaderHeight={columnHeaderHeight}
            hideFooter
            disableAggregation
            disablePivoting
            // A dragged column would go back on the next regroup, which starts the grid over.
            disableColumnReorder
            disableRowGrouping={initialGrouping === undefined}
            rowGroupingModel={grouping}
            onRowGroupingModelChange={(next) => {
              restartSelection();
              ordering?.onSort([]);
              ordering?.onFilter(false);
              // The columns grouped by so far show again.
              setVisibility(visibility);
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
            pinnedColumns={pinnedColumns}
            columnVisibilityModel={visibility}
            onColumnVisibilityModelChange={setVisibility}
            onColumnWidthChange={({ colDef, width }) =>
              setWidths((current) => ({ ...current, [colDef.field]: width }))
            }
            checkboxSelection={selectable}
            disableRowSelectionOnClick
            rowSelectionModel={selectionModel}
            onRowSelectionModelChange={select}
            {...(ordering && {
              sortModel: ordering.sortModel,
              onSortModelChange: ordering.onSort,
            })}
            onFilterModelChange={(model) => {
              ordering?.onFilter(gridFilterActiveItemsSelector(apiRef).length > 0);
              // Rows a filter hides would stay selected, and actions would take them unseen.
              if (selected.length > 0) onSelect([]);
              followFilters(model, (column) => {
                const field = fields.find(({ name }) => fieldColumn(name) === column);
                if (field?.kind !== "text") return field?.kind;
                const { type } = columns.find((each) => each.field === column) ?? {};
                return type === "singleSelect" ? "category" : "text";
              });
            }}
            // The grid's own undo changes only the cells it shows, not the tracks, and takes Cmd+Z
            // from the fields in a row's panel.
            historyStackSize={0}
            // Several selected cells copy together, and one value pasted fills them all.
            cellSelection={editable}
            onCellSelectionModelChange={(cells) => setSeveralCells(selectsSeveral(cells))}
            className={severalCells ? severalCellsClass : undefined}
            showCellVerticalBorder={editable}
            showColumnVerticalBorder={editable}
            isCellEditable={({ field, row, rowNode }) => {
              if (rowNode.type !== "leaf") return false;
              if (field === "type") return row.types.length > 1;
              if (field === "display") return row.displays.length > 1;
              if (field === "height") return row.height !== undefined;
              // In groups, the grouping column shows the names, which doesn't edit.
              return field !== "title" || grouping.length === 0;
            }}
            processRowUpdate={(next, previous) => {
              const edit = cellEdit(next, previous, fields);
              // The grid shows the row returned here a moment after this returns. The edit's own
              // rows come after it, so the grid shows them, and not the row as typed, once both have.
              if (Object.keys(edit).length > 0)
                setTimeout(() => editing?.onEdit([previous.id], edit));
              return next;
            }}
            {...(editable && {
              getDetailPanelContent: detailPanel,
              getDetailPanelHeight: detailPanelHeight,
            })}
            onCellClick={({ id, field, rowNode }, event) => {
              // A double click's second click leaves the panel as its first set it.
              if ((field === "status" || field === "source") && event.detail <= 1)
                if (rowNode.type === "leaf") apiRef.current?.toggleDetailPanel(id);
            }}
            // A group's row has no track, and so no status.
            getRowClassName={({ row }: { row: Partial<TrackTableRow> }) =>
              `track-table-${row.status?.kind ?? "group"}`
            }
            slots={tableSlots}
            slotProps={{
              ...(panelAnchor !== undefined && { panel: { target: panelAnchor } }),
              columnsManagement: { getTogglableColumns: togglableColumns(grouping) },
              columnMenu: (editing && {
                onRename: onRenameColumn,
                onRemove: editing.onRemoveField,
              }) as Partial<GridColumnMenuProps> | undefined,
            }}
            // The In session column filters by yes or no.
            localeText={{ noRowsLabel: empty, filterValueTrue: "Yes", filterValueFalse: "No" }}
            sx={dense ? tableSx : pageTableSx}
          />
        </RowDragContext>
      </DetailsContext>
      {drag.layer}
      {editing && (
        <>
          <ColorPopover
            choice={color}
            onPick={(picked) => {
              if (!color) return;
              editing.onEdit(color.ids, { color: picked });
              setColor({ ...color, color: picked });
            }}
            onClose={() => setColor(undefined)}
          />
          <ChannelColorsPopover
            anchor={channelRow ? channels.anchor : undefined}
            colors={channelRow?.colors}
            onPick={(channel, picked) => {
              if (channelRow?.colors)
                editing.onEdit([channelRow.id], {
                  colors: { ...channelRow.colors, [channel]: picked },
                });
            }}
            onClose={() => setChannels(undefined)}
          />
          <FieldPopover
            anchor={adding}
            title="Add a field"
            kinds
            confirmLabel="Add field"
            onConfirm={editing.onAddField}
            onClose={() => setAdding(undefined)}
          />
          <FieldPopover
            anchor={renaming?.anchor}
            title={`Rename ${renaming?.name ?? "field"}`}
            initialName={renaming?.name}
            confirmLabel="Rename"
            onConfirm={(name) =>
              renaming ? editing.onRenameField(renaming.name, name) : undefined
            }
            onClose={() => setRenaming(undefined)}
          />
        </>
      )}
    </Box>
  );
}

/**
 * Covers the column headers beside the select-all checkbox, which stays usable, and above the
 * bottom border, which stays visible.
 */
function HeaderCover({
  height,
  handles,
  toggles,
  children,
}: {
  /** The column headers' height. */
  height: number;
  /** Whether the drag handles' column comes before the checkboxes. */
  handles: boolean;
  /** Whether the column that opens a row's panel comes after them. */
  toggles: boolean;
  children: ReactNode;
}) {
  return (
    <Box
      sx={{
        position: "absolute",
        top: 0,
        left:
          (handles ? dragWidth : 0) +
          GRID_CHECKBOX_SELECTION_COL_DEF.width! +
          (toggles ? toggleWidth : 0),
        right: 0,
        height: height - 1,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        bgcolor: "background.default",
      }}
    >
      {children}
    </Box>
  );
}

const noDetails = () => null;

const tableSlots = {
  columnMenu: TableColumnMenu,
  detailPanelExpandIcon: ExpandIcon,
  detailPanelCollapseIcon: CollapseIcon,
};

const tableSx = (theme: Theme) => ({
  // A row's panel scrolls with the table, so it can stay in view as the columns do.
  "& .MuiDataGrid-detailPanel": { overflow: "visible" },
  // A group has no panel to open.
  "& .track-table-group .MuiDataGrid-detailPanelToggleCell": { visibility: "hidden" },
  "& .track-table-error": { bgcolor: alpha(theme.palette.error.main, 0.06) },
  "& .track-table-error:hover": { bgcolor: alpha(theme.palette.error.main, 0.1) },
  [`& .${opensClass}`]: { cursor: "pointer" },
  // The grid selects any cell clicked, and shades it until the next click. A cell on its own copies
  // and pastes by its focus, which outlines it, so only several are shaded.
  [`&:not(.${severalCellsClass}) .MuiDataGrid-cell.Mui-selected:not(.MuiDataGrid-cell--pinnedRight)`]:
    { bgcolor: "transparent" },
  // A pinned cell hides what scrolls behind it, so it keeps a color: its row's.
  [`&:not(.${severalCellsClass}) .MuiDataGrid-row:not(.Mui-selected) .MuiDataGrid-cell--pinnedRight.Mui-selected`]:
    { "--DataGrid-t-color-interactive-selected-opacity": "0" },
  // A dropdown cell's editor stays where its box was, without the editing cell's shadow.
  [`& .MuiDataGrid-cell.${selectClass}.MuiDataGrid-cell--editing`]: {
    px: "10px",
    alignItems: "center",
    boxShadow: "none",
    bgcolor: "transparent",
    "& .MuiFormControl-root": { minWidth: 0, maxWidth: 1 },
    "& .MuiInputBase-root": { height: 28 },
  },
  // A cell's pencil shows while the pointer is over it or it has focus, and always on a touch
  // screen.
  [`& .${pencilClass}`]: {
    opacity: 0,
    transition: theme.transitions.create("opacity", {
      duration: theme.transitions.duration.shortest,
    }),
  },
  [`& .MuiDataGrid-cell:hover .${pencilClass}, & .MuiDataGrid-cell:focus-within .${pencilClass}`]: {
    opacity: 1,
  },
  // A row's drag handle shows while the pointer is over the row, and always on a touch screen.
  [`& [data-field="${dragField}"]`]: { p: 0, pl: 0.5, borderRight: 0 },
  [`& [data-field="${dragField}"] .MuiDataGrid-columnSeparator`]: { display: "none" },
  [`& .${handleClass}`]: { opacity: 0 },
  [`& .MuiDataGrid-row:hover .${handleClass}`]: { opacity: 1 },
  "@media (hover: none)": { [`& .${pencilClass}, & .${handleClass}`]: { opacity: 1 } },
});
const pageTableSx = (theme: Theme) => ({ border: 0, ...tableSx(theme) });

/**
 * Which columns show: those someone showed or hid, over the grouped ones, whose values label the
 * groups instead, under a column that names each track by its `leafField`. A column grouped by shows
 * again once it isn't, and so does one that named the tracks.
 */
function useColumnVisibility(grouping: readonly string[], leafField: string) {
  const [chosen, setChosen] = useState<GridColumnVisibilityModel>({});
  const visibility = useMemo(
    () => ({
      ...(leafField !== "title" && { [leafField]: false }),
      ...chosen,
      ...Object.fromEntries(grouping.map((field) => [field, false])),
      title: grouping.length === 0,
    }),
    [chosen, grouping, leafField],
  );
  const choose = useCallback(
    // The grid's model hides the grouped columns and the one naming the tracks, which nobody chose.
    (model: GridColumnVisibilityModel) =>
      setChosen((current) => {
        const next = { ...model, ...Object.fromEntries(grouping.map((field) => [field, true])) };
        if (leafField !== "title" && !model[leafField] && current[leafField] === undefined)
          delete next[leafField];
        return next;
      }),
    [grouping, leafField],
  );
  return [visibility, choose] as const;
}

/**
 * The grid's own selection, which adds the groups whose tracks are all selected, so their
 * checkboxes show it. It stands while it selects the page's tracks. Otherwise, as when the page
 * clears the selection or the grid regroups, the grid gets the tracks and adds the groups again.
 */
function useGroupSelection(
  rows: readonly TrackTableRow[],
  selected: readonly string[],
  onSelect: (ids: string[]) => void,
) {
  const [own, setOwn] = useState<{ model: GridRowSelectionModel; tracks: readonly string[] }>();
  const tracksModel = useMemo<GridRowSelectionModel>(
    () => ({ type: "include", ids: new Set(selected) }),
    [selected],
  );
  const model = own && sameIds(own.tracks, selected) ? own.model : tracksModel;
  const select = (next: GridRowSelectionModel) => {
    const tracks = selectedIds(next, rows);
    setOwn({ model: next, tracks });
    // Only a change of tracks goes to the page, or adding groups would answer it every time.
    if (!sameIds(tracks, selected)) onSelect(tracks);
  };
  return [model, select, () => setOwn(undefined)] as const;
}
