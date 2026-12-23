import AccountTreeOutlined from "@mui/icons-material/AccountTreeOutlined";
import AddCircleOutline from "@mui/icons-material/AddCircleOutline";
import ArrowDropDown from "@mui/icons-material/ArrowDropDown";
import Check from "@mui/icons-material/Check";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ContentCopy from "@mui/icons-material/ContentCopy";
import DragIndicator from "@mui/icons-material/DragIndicator";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import DriveFileRenameOutline from "@mui/icons-material/DriveFileRenameOutline";
import KeyboardArrowDown from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowRight from "@mui/icons-material/KeyboardArrowRight";
import LinkOff from "@mui/icons-material/LinkOff";
import Tune from "@mui/icons-material/Tune";
import VerticalAlignBottom from "@mui/icons-material/VerticalAlignBottom";
import VerticalAlignTop from "@mui/icons-material/VerticalAlignTop";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import type { Theme } from "@mui/material/styles";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import Typography from "@mui/material/Typography";
import {
  DataGridPremium,
  GRID_CHECKBOX_SELECTION_COL_DEF,
  GRID_DETAIL_PANEL_TOGGLE_COL_DEF,
  GRID_DETAIL_PANEL_TOGGLE_FIELD,
  gridExpandedSortedRowIdsSelector,
  gridFilteredDescendantCountLookupSelector,
  gridRowIdSelector,
  gridRowNodeSelector,
  gridSortedRowIdsSelector,
  useGridApiContext,
  useGridApiRef,
  useGridSelector,
  type GridColDef,
  type GridGroupNode,
  type GridRenderCellParams,
  type GridRowSelectionModel,
  type GridSortCellParams,
  type GridSortModel,
  type GridTreeNode,
} from "@mui/x-data-grid-premium";
import { useMemo, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { FieldPopover } from "../../features/collections/components/TrackEditControls";
import {
  BarButton,
  BarDivider,
  SelectionToolbar,
} from "../../features/collections/components/SelectionToolbar";
import { fieldColumn, tableColumns } from "../../features/collections/components/trackTableColumns";
import { libraryTableRow, saved, savedTableRow } from "../../features/collections/collectionRows";
import { tableFields, type TrackTableRow } from "../../features/collections/tableRows";
import { editEntry } from "../../features/collections/trackEdits";
import { trackRow } from "../../features/collections/views";
import { ActionMenu, MenuAction } from "../../shared/ui/ActionMenu";
import { Button } from "../../shared/ui/Button";
import { IconButton } from "../../shared/ui/IconButton";
import { StatusSnackbar } from "../../shared/ui/StatusSnackbar";
import { UndoSnackbar } from "../../shared/ui/UndoSnackbar";
import type { MockCollection, MockSet, MockTrack } from "./data";
import { inOrder, placeTracks, wholeSets, type Place } from "./order";
import { dragName, useRowDrag } from "./useRowDrag";
import { BracketIcon, BracketPiece, counted, useMockSession, type MockSession } from "./parts";

// MOCKUP ONLY: the Collections page's table with track sets. It uses the app's own columns, with
// the name column drawn again, and MUI's row grouping with the grouping column hidden.

/** Hidden columns: what groups tracks into sets, and the order the collection keeps. */
const setColumn = "trackSet";
const orderColumn = "order";
const rowHeight = 52;
const headerHeight = 56;

type Row = TrackTableRow & { setId?: string; order: number; mock: MockTrack };
type Params = GridRenderCellParams<Row>;

const isSetNode = (node: GridTreeNode): node is GridGroupNode =>
  node.type === "group" && node.groupingField === setColumn;

type SetTableProps = {
  collection: MockCollection;
  /** Whether the user can edit it, or only add from it, as with the Library's. */
  editable: boolean;
  /** The metadata field to group by at first, in place of sets. */
  groupBy?: string;
  /** Tracks the session shows at first. */
  inSession?: readonly string[];
};

export function SetTable({ collection, editable, groupBy, inSession }: SetTableProps) {
  const [tracks, setTracks] = useState(collection.tracks);
  const [sets, setSets] = useState(collection.sets);
  const [fieldGrouping, setFieldGrouping] = useState(groupBy ? [fieldColumn(groupBy)] : []);
  const [sortModel, setSortModel] = useState<GridSortModel>([]);
  const [selection, setSelection] = useState<GridRowSelectionModel>(noSelection);
  const [naming, setNaming] = useState<Naming>();
  const [filtered, setFiltered] = useState(false);
  const [undo, setUndo] = useState<{ id: string; message: string; restore: () => void }>();
  const session = useMockSession(sets, inSession);
  const apiRef = useGridApiRef();

  const bySets = fieldGrouping.length === 0;
  // The whole rule: sets lay out the table until a field does.
  const grouping = bySets ? (sets.length > 0 ? [setColumn] : []) : fieldGrouping;
  const rows = useMemo(
    () =>
      tracks.map((track, order): Row => {
        const state = session.shown.has(track.id) ? "this" : "none";
        const row = { ...track, inSession: { state, tracks: [] } as const };
        return {
          ...(editable ? savedTableRow(row, saved) : libraryTableRow(row)),
          setId: track.setId,
          order,
          mock: track,
        };
      }),
    [tracks, editable, session.shown],
  );
  const fields = useMemo(() => tableFields(tracks.map(({ entry }) => entry)), [tracks]);
  const chosen = tracks.filter(({ id }) =>
    selection.type === "include" ? selection.ids.has(id) : !selection.ids.has(id),
  );

  /** Changes the tracks, dropping any set left with fewer than two, as sessions do. */
  function change(next: MockTrack[], nextSets = sets) {
    const kept = nextSets.filter(({ id }) => next.filter(({ setId }) => setId === id).length > 1);
    const ids = new Set(kept.map(({ id }) => id));
    // Before the tracks change, as the grid then reports the selection it had over the page's.
    flushSync(() => setSelection(noSelection));
    const loose = next.map((track) =>
      track.setId && !ids.has(track.setId) ? { ...track, setId: undefined } : track,
    );
    setTracks(inOrder(loose, kept));
    setSets(kept);
  }
  /** A change of order, which can be undone. */
  function reorder(message: string, next: MockTrack[]) {
    const before = { tracks, sets };
    change(next);
    const dissolved = sets.filter(
      ({ id }) => next.filter(({ setId }) => setId === id).length === 1,
    );
    session.dismiss();
    setUndo({
      id: crypto.randomUUID(),
      message: [
        message,
        ...dissolved.map(({ title }) => `“${title}” had one track left, so it’s no longer a set`),
      ].join(". "),
      restore: () => change(before.tracks, before.sets),
    });
  }
  function place(ids: ReadonlySet<string>, to: Place) {
    const next = placeTracks(tracks, sets, ids, to);
    const same = next.every(({ id, setId }, i) => id === tracks[i].id && setId === tracks[i].setId);
    if (same) return;
    const moved = tracks.filter(({ id }) => ids.has(id));
    const set = sets.find(({ id }) => moved.every(({ setId }) => setId === id));
    const whole = set && wholeSets(tracks, ids).has(set.id);
    const joined = moved.some(({ setId }) => setId !== to.setId) && to.setId;
    const into = joined ? ` into “${sets.find(({ id }) => id === to.setId)?.title}”` : "";
    reorder(`Moved ${dragName(moved, whole ? set : undefined)}${into}`, next);
  }
  const actions: SetActions = {
    ungroup(set) {
      change(tracks.map((each) => (each.setId === set.id ? { ...each, setId: undefined } : each)));
      session.say(`Ungrouped “${set.title}”. Its tracks stay in the collection.`);
    },
    moveTo(moved, setId) {
      const ids = new Set(moved.map(({ id }) => id));
      change(tracks.map((each) => (ids.has(each.id) ? { ...each, setId } : each)));
    },
    remove(removed) {
      const ids = new Set(removed.map(({ id }) => id));
      change(tracks.filter(({ id }) => !ids.has(id)));
      session.say(`Moved ${counted(removed.length, "track")} to Recently deleted`);
    },
    rename: (set, anchor) => setNaming({ kind: "rename", set, anchor }),
    toEdge(moved, edge) {
      const ids = new Set(moved.map(({ id }) => id));
      // A set's track moves within its set, and a set or a track on its own within the collection.
      const setId = wholeSets(tracks, ids).size > 0 ? undefined : moved[0].setId;
      const first = tracks.find((track) => setId === undefined || track.setId === setId)!.id;
      place(ids, { setId, before: edge === "top" ? first : undefined });
    },
  };
  function group(title: string, ids: ReadonlySet<string>) {
    const id = crypto.randomUUID();
    change(
      tracks.map((track) => (ids.has(track.id) ? { ...track, setId: id } : track)),
      [...sets, { id, title }],
    );
  }

  const drag = useRowDrag({ apiRef, tracks, sets, onPlace: place });
  // The order the collection keeps shows only while nothing else orders, groups, or hides rows.
  const orderable = editable && bySets && sortModel.length === 0 && !filtered;
  const columns = useColumns({
    rows,
    tracks,
    sets,
    fields,
    editable,
    bySets,
    session,
    actions,
    orderable,
    onDrag(event, tracksOfRow, set) {
      // Dragging a selected row takes everything selected.
      const all = tracksOfRow.every(({ id }) => chosen.some((each) => each.id === id));
      const moving = all ? chosen : tracksOfRow;
      const alone = moving.length === tracksOfRow.length ? set : undefined;
      drag.start(event, new Set(moving.map(({ id }) => id)), dragName(moving, alone));
    },
  });
  const wholeSet = sets.find(({ id }) => {
    const members = tracks.filter(({ setId }) => setId === id);
    return members.length === chosen.length && chosen.every(({ setId }) => setId === id);
  });

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", height: 1, bgcolor: "background.default" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, py: 1.5 }}>
        <Typography variant="h6" component="h1" sx={{ flexGrow: 1 }}>
          {collection.name}
        </Typography>
        {editable && bySets && sortModel.length > 0 && (
          <>
            <Button
              size="small"
              variant="secondary"
              disabled={filtered}
              title={filtered ? "Clear the filter first" : undefined}
              onClick={() => {
                const sorted = gridSortedRowIdsSelector(apiRef);
                const next = sorted.flatMap((id) => tracks.find((track) => track.id === id) ?? []);
                setSortModel([]);
                reorder("Saved the sort as the collection’s order", next);
              }}
            >
              Save as collection order
            </Button>
            <Button size="small" variant="neutral" onClick={() => setSortModel([])}>
              Clear sort
            </Button>
          </>
        )}
        <GroupByMenu
          fields={fields.map(({ name }) => name)}
          grouping={fieldGrouping}
          hasSets={sets.length > 0}
          onChange={(next) => {
            setFieldGrouping(next);
            setSortModel([]);
          }}
        />
      </Box>
      <Box
        sx={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          flexGrow: 1,
          minHeight: 0,
        }}
      >
        {chosen.length > 0 && (
          <Box
            sx={{
              position: "absolute",
              top: 0,
              left: 50 + (editable ? dragWidth : 0),
              right: 0,
              height: headerHeight - 1,
              zIndex: 50,
              display: "flex",
              alignItems: "center",
              bgcolor: "background.default",
            }}
          >
            <SelectionToolbar labelsFrom={800} sx={{ flexGrow: 1, px: 1 }}>
              <Typography variant="body2" sx={{ mr: 1 }}>
                {chosen.length} selected
              </Typography>
              <BarButton
                icon={<AddCircleOutline />}
                label="Add to session"
                alwaysLabeled
                onClick={() => {
                  session.add(chosen);
                  setSelection(noSelection);
                }}
              />
              <BarDivider />
              {editable && wholeSet && (
                <BarButton
                  icon={<LinkOff />}
                  label="Ungroup"
                  onClick={() => actions.ungroup(wholeSet)}
                />
              )}
              {editable && !wholeSet && chosen.length > 1 && (
                <BarButton
                  icon={<AccountTreeOutlined />}
                  label="Group into a set"
                  popup="dialog"
                  onClick={(event) =>
                    setNaming({
                      kind: "group",
                      ids: new Set(chosen.map(({ id }) => id)),
                      anchor: event.currentTarget,
                    })
                  }
                />
              )}
              <BarButton icon={<ContentCopy />} label="Copy to" onClick={() => undefined} />
              {editable && (
                <BarButton
                  icon={<DeleteOutline />}
                  label="Remove"
                  danger
                  onClick={() => actions.remove(chosen)}
                />
              )}
              <Button
                size="small"
                onClick={() => setSelection(noSelection)}
                sx={{ ml: "auto", minWidth: 0 }}
              >
                Clear
              </Button>
            </SelectionToolbar>
          </Box>
        )}
        <DataGridPremium<Row>
          key={JSON.stringify(grouping)}
          apiRef={apiRef}
          aria-label="Tracks"
          rows={rows}
          columns={columns}
          columnHeaderHeight={headerHeight}
          // A field's group is a heading, shorter than a track or a set.
          getRowHeight={({ id }) => {
            const node = apiRef.current?.getRowNode(id);
            return node?.type === "group" && !isSetNode(node) ? 36 : rowHeight;
          }}
          hideFooter
          disableAggregation
          disablePivoting
          disableColumnReorder
          rowGroupingModel={grouping}
          onRowGroupingModelChange={(next) => {
            // A column menu adds its field after the sets, which it replaces.
            setFieldGrouping(next.filter((field) => field !== setColumn));
            setSortModel([]);
          }}
          isGroupExpandedByDefault={() => true}
          columnVisibilityModel={{
            __row_group_by_columns_group__: false,
            [setColumn]: false,
            [orderColumn]: false,
            fileType: false,
            ...Object.fromEntries(fieldGrouping.map((field) => [field, false])),
          }}
          // Sorted by the collection's order unless a column sorts, as MUI otherwise lists every
          // set below the tracks on their own.
          sortModel={
            sortModel.length === 0 && bySets ? [{ field: orderColumn, sort: "asc" }] : sortModel
          }
          onSortModelChange={(next) =>
            setSortModel(next.filter(({ field }) => field !== orderColumn))
          }
          pinnedColumns={{ right: ["inSession", GRID_DETAIL_PANEL_TOGGLE_FIELD, "actions"] }}
          onFilterModelChange={({ items, quickFilterValues = [] }) =>
            setFiltered(
              quickFilterValues.length > 0 || items.some(({ value }) => value !== undefined),
            )
          }
          checkboxSelection
          disableRowSelectionOnClick
          rowSelectionModel={selection}
          onRowSelectionModelChange={setSelection}
          showCellVerticalBorder={editable}
          showColumnVerticalBorder={editable}
          isCellEditable={({ field, row, rowNode }) =>
            rowNode.type === "leaf" &&
            (field === "type"
              ? row.types.length > 1
              : field === "display"
                ? row.displays.length > 1
                : true)
          }
          processRowUpdate={(next, previous) => {
            if (next.title !== previous.title)
              setTimeout(() =>
                setTracks((current) =>
                  current.map((track) =>
                    track.id === next.id
                      ? {
                          ...track,
                          ...trackRow({
                            id: track.id,
                            entry: editEntry(track.entry, { title: next.title }),
                          }),
                        }
                      : track,
                  ),
                ),
              );
            return next;
          }}
          {...(editable && {
            getDetailPanelContent: ({ row }: { row: Row }) => (
              <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
                {row.title}’s settings open here, as they do now.
              </Typography>
            ),
            getDetailPanelHeight: () => "auto" as const,
          })}
          getRowClassName={({ id }) => {
            const node = apiRef.current?.getRowNode(id);
            if (node?.type !== "group") return "";
            return isSetNode(node) ? "mock-set" : "mock-field-group";
          }}
          slots={{ detailPanelExpandIcon: SettingsIcon, detailPanelCollapseIcon: OpenSettingsIcon }}
          sx={tableSx}
        />
      </Box>
      <FieldPopover
        anchor={naming?.anchor}
        title={naming?.kind === "rename" ? "Rename track set" : "New track set"}
        initialName={naming?.kind === "rename" ? naming.set.title : undefined}
        confirmLabel={naming?.kind === "rename" ? "Rename" : "Group"}
        onConfirm={(title) => {
          if (!title) return "Enter a name.";
          if (naming?.kind === "rename")
            setSets(sets.map((set) => (set.id === naming.set.id ? { ...set, title } : set)));
          else if (naming) group(title, naming.ids);
          return undefined;
        }}
        onClose={() => setNaming(undefined)}
      />
      {drag.overlay}
      <UndoSnackbar
        id={undo?.id}
        message={undo?.message ?? ""}
        onUndo={() => {
          undo?.restore();
          setUndo(undefined);
        }}
        onClose={() => setUndo(undefined)}
      />
      <StatusSnackbar
        id={session.notice?.id}
        message={session.notice?.message ?? ""}
        onClose={session.dismiss}
      />
    </Box>
  );
}

const noSelection: GridRowSelectionModel = { type: "include", ids: new Set() };

type Naming = { anchor: HTMLElement } & (
  | { kind: "rename"; set: MockSet }
  | { kind: "group"; ids: ReadonlySet<string> }
);

type SetActions = {
  ungroup: (set: MockSet) => void;
  moveTo: (tracks: readonly MockTrack[], setId: string | undefined) => void;
  remove: (tracks: readonly MockTrack[]) => void;
  rename: (set: MockSet, anchor: HTMLElement) => void;
  toEdge: (tracks: readonly MockTrack[], edge: "top" | "bottom") => void;
};

/** What lays out the table: its sets, or the one or more metadata fields chosen instead. */
function GroupByMenu({
  fields,
  grouping,
  hasSets,
  onChange,
}: {
  fields: readonly string[];
  grouping: readonly string[];
  hasSets: boolean;
  onChange: (grouping: string[]) => void;
}) {
  const none = hasSets ? "Track sets" : "None";
  const names = grouping.map((column) => column.replace("metadata:", ""));
  const option = (label: string, on: boolean, next: string[]) => (
    <MenuAction
      key={label}
      label={label}
      icon={on ? <Check fontSize="small" /> : <Box sx={{ width: 20 }} />}
      onClick={() => onChange(next)}
    />
  );
  return (
    <ActionMenu
      label="Group by"
      trigger={({ open, controls, onClick }) => (
        <Button
          size="small"
          variant="neutral"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={controls}
          endIcon={<ArrowDropDown />}
          onClick={onClick}
        >
          Group by: {names.join(", ") || none}
        </Button>
      )}
    >
      {option(none, grouping.length === 0, [])}
      <Divider />
      {fields.map((name) => option(name, names.includes(name), [fieldColumn(name)]))}
    </ActionMenu>
  );
}

type ColumnsOptions = {
  rows: readonly Row[];
  tracks: readonly MockTrack[];
  sets: readonly MockSet[];
  fields: ReturnType<typeof tableFields>;
  editable: boolean;
  bySets: boolean;
  session: MockSession;
  actions: SetActions;
  /** Whether rows can be dragged now. */
  orderable: boolean;
  onDrag: (event: PointerEvent, tracks: readonly MockTrack[], set?: MockSet) => void;
};

/**
 * A row's place in the collection: a set's is its first track's. Read from the grid's rows, as it
 * sorts new rows before it has the new columns, whose own copy of the order would be the last one.
 */
function placeOf({ api, id, rowNode }: GridSortCellParams<Row>): number {
  if (rowNode.type !== "group") return (api.getRow(id) as Row).order;
  return Math.min(...rowNode.children.map((child) => (api.getRow(child) as Row).order));
}

/** The drag handle's column, before the checkboxes. */
const dragColumn = "drag";
const dragWidth = 24;

function useColumns(options: ColumnsOptions): GridColDef<Row>[] {
  const { rows, tracks, sets, fields, editable, bySets, session, actions } = options;
  const { orderable, onDrag } = options;
  const setOf = (node: GridTreeNode) =>
    isSetNode(node) ? sets.find(({ id }) => id === node.groupingKey) : undefined;
  const membersOf = (set: MockSet) => tracks.filter(({ setId }) => setId === set.id);

  const base = tableColumns({
    rows,
    fields,
    kept: new Map(),
    editable,
    status: false,
    renderActions: () => null,
    setColor: () => undefined,
    setChannels: () => undefined,
    setAdding: () => undefined,
  }) as unknown as GridColDef<Row>[];
  const unpinned = base.length - 1;

  const columns = base.map((column): GridColDef<Row> => {
    if (column.field === "title")
      return {
        ...column,
        // Room for the tags that name sets, once a field groups the tracks.
        minWidth: bySets ? 320 : 440,
        // A set or a heading takes the row, up to the pinned columns.
        colSpan: (_, row, _column, api) =>
          gridRowNodeSelector(api, gridRowIdSelector(api, row))?.type === "group" ? unpinned : 1,
        // So a set sorts among tracks by its name.
        valueGetter: (_, row, _column, api) => {
          const node = gridRowNodeSelector(api, gridRowIdSelector(api, row));
          if (node?.type !== "group") return row.title;
          return setOf(node)?.title ?? node.groupingKey;
        },
        renderCell: (params) => {
          const { rowNode } = params;
          const set = setOf(rowNode);
          if (set) return <SetName params={params} set={set} total={membersOf(set).length} />;
          if (rowNode.type === "group") return <FieldHeading params={params} node={rowNode} />;
          const tag = bySets ? undefined : sets.find(({ id }) => id === params.row.setId);
          return (
            <TrackName params={params} slot={sets.length > 0 || !bySets} inSet={bySets} tag={tag}>
              {column.renderCell!({ ...params, rowNode: { ...rowNode, depth: 0 } })}
            </TrackName>
          );
        },
      };
    if (column.field === "actions")
      return {
        ...column,
        renderCell: (params) => {
          const set = setOf(params.rowNode);
          if (set)
            return editable ? (
              <SetMenu set={set} members={membersOf(set)} actions={actions} />
            ) : null;
          if (params.rowNode.type !== "leaf" || !editable) return null;
          return <TrackMenu track={params.row.mock} sets={sets} actions={actions} />;
        },
      };
    return column;
  });

  const inSession: GridColDef<Row> = {
    field: "inSession",
    headerName: "In session",
    type: "boolean",
    valueGetter: (_, row) => row.inSession?.state === "this",
    width: 110,
    display: "flex",
    align: "center",
    headerAlign: "center",
    pinnable: false,
    renderCell: (params) => {
      const set = setOf(params.rowNode);
      if (set)
        return (
          <SessionButton tracks={membersOf(set)} name={`the set ${set.title}`} session={session} />
        );
      if (params.rowNode.type === "group")
        return <FieldSessionButton node={params.rowNode} session={session} />;
      return <SessionButton tracks={[params.row.mock]} session={session} />;
    },
  };
  const handle: GridColDef<Row> = {
    field: dragColumn,
    headerName: "",
    width: dragWidth,
    minWidth: dragWidth,
    sortable: false,
    filterable: false,
    hideable: false,
    disableColumnMenu: true,
    resizable: false,
    display: "flex",
    renderHeader: () => null,
    renderCell: ({ rowNode, row }) => {
      const set = setOf(rowNode);
      if (!orderable || (!set && rowNode.type !== "leaf")) return null;
      return (
        <Box
          className="mock-drag"
          title="Drag to reorder"
          // For the pointer only: the row's menu moves it from the keyboard.
          onPointerDown={(event) => onDrag(event, set ? membersOf(set) : [row.mock], set)}
          sx={{
            display: "flex",
            alignItems: "center",
            height: 1,
            cursor: "grab",
            touchAction: "none",
            color: "text.secondary",
          }}
        >
          <DragIndicator fontSize="small" />
        </Box>
      );
    },
  };
  return [
    ...(editable ? [handle, GRID_CHECKBOX_SELECTION_COL_DEF as GridColDef<Row>] : []),
    ...columns.slice(0, -1),
    { field: setColumn, headerName: "Track set", valueGetter: (_, row) => row.setId },
    {
      field: orderColumn,
      headerName: "Order",
      sortComparator: (_a, _b, a, b) => placeOf(a) - placeOf(b),
    },
    inSession,
    ...(editable
      ? [{ ...GRID_DETAIL_PANEL_TOGGLE_COL_DEF, width: 44 } as unknown as GridColDef<Row>]
      : []),
    columns.at(-1)!,
  ];
}

// The space before a name: a set's chevron, or a track's piece of its set's bracket.
const slotWidth = 30;

function Chevron({ params, node }: { params: Params; node: GridGroupNode }) {
  const apiRef = useGridApiContext();
  const open = node.childrenExpanded;
  const Icon = open ? KeyboardArrowDown : KeyboardArrowRight;
  return (
    <IconButton
      size="small"
      tabIndex={params.tabIndex}
      label={open ? "Hide its tracks" : "Show its tracks"}
      aria-expanded={open ?? false}
      onClick={(event) => {
        event.stopPropagation();
        apiRef.current.setRowChildrenExpansion(node.id, !open);
      }}
      sx={{ width: slotWidth, height: slotWidth, ml: -0.75, flexShrink: 0 }}
    >
      <Icon fontSize="small" />
    </IconButton>
  );
}

/** How many of a group's tracks show, out of all of them while a filter hides some. */
function useShownCount(node: GridTreeNode) {
  const apiRef = useGridApiContext();
  return useGridSelector(apiRef, gridFilteredDescendantCountLookupSelector)[node.id] ?? 0;
}

/** A set's row: an item of the collection, in the weight of a name, with how many it holds. */
function SetName({ params, set, total }: { params: Params; set: MockSet; total: number }) {
  const shown = useShownCount(params.rowNode);
  return (
    <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, width: 1 }}>
      <Chevron params={params} node={params.rowNode as GridGroupNode} />
      <Typography variant="inherit" noWrap sx={{ fontWeight: 600 }}>
        {set.title}
      </Typography>
      <Typography variant="inherit" color="text.secondary" noWrap sx={{ ml: 1, flexShrink: 0 }}>
        {shown < total ? `${shown} of ${counted(total, "track")}` : counted(total, "track")}
      </Typography>
    </Box>
  );
}

/** A field's group: a heading that says which field and value. Only its In session cell acts. */
function FieldHeading({ params, node }: { params: Params; node: GridGroupNode }) {
  const shown = useShownCount(node);
  return (
    <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, pl: node.depth * 2 }}>
      <Chevron params={params} node={node} />
      <Typography variant="caption" color="text.secondary" noWrap sx={{ mr: 1 }}>
        {node.groupingField?.replace("metadata:", "")}
      </Typography>
      <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
        {String(node.groupingKey)}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ ml: 1 }}>
        {shown}
      </Typography>
    </Box>
  );
}

/** A track's name after its set's bracket, or before a tag that names its set. */
function TrackName({
  params,
  slot,
  inSet,
  tag,
  children,
}: {
  params: Params;
  slot: boolean;
  /** Whether the table is laid out by sets, so a track inside one is a set's. */
  inSet: boolean;
  tag: MockSet | undefined;
  children: React.ReactNode;
}) {
  const apiRef = useGridApiContext();
  const order = useGridSelector(apiRef, gridExpandedSortedRowIdsSelector);
  const { rowNode, id } = params;
  const member = inSet && rowNode.depth > 0;
  const at = order.indexOf(id);
  const beside = (offset: number) => {
    const other = order[at + offset];
    return other !== undefined && apiRef.current.getRowNode(other)?.parent === rowNode.parent;
  };
  return (
    <Box sx={{ position: "relative", display: "flex", alignItems: "center", width: 1, height: 1 }}>
      {slot && (
        <Box
          sx={{
            position: "relative",
            alignSelf: "stretch",
            flexShrink: 0,
            width: slotWidth - 6 + (member ? 12 : 0) + (inSet ? 0 : rowNode.depth * 12),
          }}
        >
          {member && (
            <Box sx={{ position: "absolute", left: 14, top: 0, bottom: 0 }}>
              <BracketPiece first={!beside(-1)} last={!beside(1)} />
            </Box>
          )}
        </Box>
      )}
      <Box sx={{ flexGrow: 1, minWidth: 0, height: 1 }}>{children}</Box>
      {tag && (
        <Box
          title={`In the track set “${tag.title}”`}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            maxWidth: 0.45,
            flexShrink: 0,
            ml: 1,
            color: "text.secondary",
          }}
        >
          <BracketIcon />
          <Typography variant="caption" noWrap>
            {tag.title}
          </Typography>
        </Box>
      )}
    </Box>
  );
}

/** A field's group in the session: the tracks it shows, so a filter's hidden ones stay out. */
function FieldSessionButton({ node, session }: { node: GridGroupNode; session: MockSession }) {
  const apiRef = useGridApiContext();
  // Draws again when a filter changes which tracks the group shows.
  useShownCount(node);
  const tracks = apiRef.current
    .getRowGroupChildren({ groupId: node.id, skipAutoGeneratedRows: true, applyFiltering: true })
    .flatMap((id) => apiRef.current.getRow(id)?.mock ?? []);
  if (tracks.length === 0) return null;
  const name = tracks.length === 1 ? undefined : `${node.groupingKey}`;
  return <SessionButton tracks={tracks} name={name} session={session} />;
}

/** Adds tracks to the session, or removes them once the session shows them all. */
function SessionButton({
  tracks,
  name = tracks[0].title,
  session,
}: {
  tracks: readonly MockTrack[];
  /** What the tracks are together: a set or a field's group. */
  name?: string;
  session: MockSession;
}) {
  const shown = tracks.filter(({ id }) => session.shown.has(id)).length;
  if (shown === tracks.length)
    return (
      <IconButton
        size="small"
        tone="primary"
        label={`Remove ${name} from the session`}
        onClick={() => session.remove(tracks)}
      >
        <CheckCircle fontSize="small" />
      </IconButton>
    );
  return (
    <Box sx={{ position: "relative", display: "inline-flex" }}>
      <IconButton
        size="small"
        label={
          shown > 0
            ? `Add the other ${tracks.length - shown} tracks of ${name} to the session`
            : `Add ${name} to the session`
        }
        onClick={() => session.add(tracks)}
      >
        <AddCircleOutline fontSize="small" />
      </IconButton>
      {shown > 0 && (
        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ position: "absolute", left: 1, ml: "100%", top: 9, whiteSpace: "nowrap" }}
        >
          {shown}/{tracks.length}
        </Typography>
      )}
    </Box>
  );
}

/** Moving a row without dragging it, for the keyboard, touch, and long tables. */
function EdgeActions({
  tracks,
  within = "",
  actions,
}: {
  tracks: readonly MockTrack[];
  within?: string;
  actions: SetActions;
}) {
  return (
    <>
      <MenuAction
        icon={<VerticalAlignTop fontSize="small" />}
        label={`Move to top${within}`}
        onClick={() => actions.toEdge(tracks, "top")}
      />
      <MenuAction
        icon={<VerticalAlignBottom fontSize="small" />}
        label={`Move to bottom${within}`}
        onClick={() => actions.toEdge(tracks, "bottom")}
      />
    </>
  );
}

function SetMenu({
  set,
  members,
  actions,
}: {
  set: MockSet;
  members: readonly MockTrack[];
  actions: SetActions;
}) {
  const [button, setButton] = useState<HTMLElement | null>(null);
  return (
    <Box ref={setButton} sx={{ display: "inline-flex" }}>
      <ActionMenu label={`Actions for track set ${set.title}`}>
        <MenuAction
          icon={<DriveFileRenameOutline fontSize="small" />}
          label="Rename set"
          onClick={() => button && actions.rename(set, button)}
        />
        <MenuAction
          icon={<LinkOff fontSize="small" />}
          label="Ungroup"
          onClick={() => actions.ungroup(set)}
        />
        <EdgeActions tracks={members} actions={actions} />
        <MenuAction
          icon={<ContentCopy fontSize="small" />}
          label="Copy to collection"
          onClick={() => undefined}
        />
        <Divider />
        <MenuAction
          icon={<DeleteOutline fontSize="small" />}
          label={`Remove set and its ${counted(members.length, "track")}`}
          tone="danger"
          onClick={() => actions.remove(members)}
        />
      </ActionMenu>
    </Box>
  );
}

function TrackMenu({
  track,
  sets,
  actions,
}: {
  track: MockTrack;
  sets: readonly MockSet[];
  actions: SetActions;
}) {
  return (
    <ActionMenu label={`Actions for track ${track.title}`}>
      <EdgeActions tracks={[track]} within={track.setId ? " of set" : ""} actions={actions} />
      {track.setId && (
        <MenuAction
          icon={<LinkOff fontSize="small" />}
          label="Take out of set"
          onClick={() => actions.moveTo([track], undefined)}
        />
      )}
      {sets
        .filter(({ id }) => id !== track.setId)
        .map(({ id, title }) => (
          <MenuAction
            key={id}
            icon={<AccountTreeOutlined fontSize="small" />}
            label={`Move to set “${title}”`}
            onClick={() => actions.moveTo([track], id)}
          />
        ))}
      <Divider />
      <MenuAction
        icon={<DeleteOutline fontSize="small" />}
        label="Remove from collection"
        tone="danger"
        onClick={() => actions.remove([track])}
      />
    </ActionMenu>
  );
}

// A track's settings open from sliders, so a chevron only ever shows or hides tracks.
type ToggleIconProps = { fontSize?: SvgIconProps["fontSize"] };
const SettingsIcon = ({ fontSize }: ToggleIconProps) => <Tune fontSize={fontSize} />;
const OpenSettingsIcon = ({ fontSize }: ToggleIconProps) => (
  <Tune fontSize={fontSize} color="primary" />
);

const tableSx = (theme: Theme) => ({
  border: 0,
  // A group's row has no settings of its own to open.
  "& .mock-set .MuiDataGrid-detailPanelToggleCell, & .mock-field-group .MuiDataGrid-detailPanelToggleCell":
    { visibility: "hidden" },
  "& .mock-field-group, & .mock-field-group .MuiDataGrid-cell, & .mock-field-group:hover": {
    bgcolor: theme.palette.grey[100],
  },
  // The bracket's pieces meet across the line between rows.
  "& .MuiDataGrid-cell[data-field='title']": { overflow: "visible" },
  // The handle shows with the pointer over its row, and always on a touch screen.
  "& .MuiDataGrid-cell[data-field='drag'], & .MuiDataGrid-columnHeader[data-field='drag']": {
    p: 0,
    pl: 0.5,
    borderRight: 0,
  },
  "& .MuiDataGrid-columnHeader[data-field='drag'] .MuiDataGrid-columnSeparator": {
    display: "none",
  },
  "& .mock-drag": { opacity: 0 },
  "& .MuiDataGrid-row:hover .mock-drag": { opacity: 1 },
  "@media (hover: none)": { "& .mock-drag": { opacity: 1 } },
  "& .track-table-edit": { opacity: 0 },
  "& .MuiDataGrid-cell:hover .track-table-edit, & .MuiDataGrid-cell:focus-within .track-table-edit":
    { opacity: 1 },
  "& .MuiDataGrid-cell.track-table-select.MuiDataGrid-cell--editing": {
    px: "10px",
    alignItems: "center",
    boxShadow: "none",
    bgcolor: "transparent",
  },
});
