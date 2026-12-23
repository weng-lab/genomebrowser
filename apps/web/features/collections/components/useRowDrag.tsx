import DragIndicator from "@mui/icons-material/DragIndicator";
import Box from "@mui/material/Box";
import GlobalStyles from "@mui/material/GlobalStyles";
import Portal from "@mui/material/Portal";
import Typography from "@mui/material/Typography";
import { gridExpandedSortedRowIdsSelector, type GridColDef } from "@mui/x-data-grid-premium";
import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import { dragDistance } from "../../../shared/ui/dragSensors";
import type { TrackPlace } from "../schema";
import type { TrackTableRow } from "../tableRows";
import type { GridApiRef, TrackTableOrdering } from "./TrackTable";

// Dragging tracks to put them in order. MUI's own row dragging moves one row at a time, however
// many are selected.

/** Starts dragging a row from its handle, or undefined while rows can't be dragged. */
type StartDrag = (event: ReactPointerEvent, row: TrackTableRow) => void;
/** What the handles start. Its changes draw the handles again without building the columns again. */
export const RowDragContext = createContext<StartDrag | undefined>(undefined);

/** A row's drag handle, which the table shows while the pointer is over the row. */
export const handleClass = "track-table-drag";
export const dragWidth = 24;
export const dragField = "drag";

/** The drag handles' column, which only the pointer uses: the row's menu moves it from the keyboard. */
export const dragColumn: GridColDef<TrackTableRow> = {
  field: dragField,
  headerName: "Reorder",
  width: dragWidth,
  minWidth: dragWidth,
  sortable: false,
  filterable: false,
  hideable: false,
  groupable: false,
  pinnable: false,
  resizable: false,
  disableColumnMenu: true,
  disableExport: true,
  display: "flex",
  renderHeader: () => null,
  renderCell: ({ row }) => <DragHandle row={row} />,
};

function DragHandle({ row }: { row: TrackTableRow }) {
  const start = use(RowDragContext);
  if (!start) return null;
  return (
    <Box
      className={handleClass}
      aria-hidden
      title="Drag to reorder"
      onPointerDown={(event) => start(event, row)}
      // Or the grid would select the cells the pointer passes.
      onMouseDown={(event) => event.stopPropagation()}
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
}

/** Where a drop would put the rows, and the line that shows it, in the window. */
type Target = { to: TrackPlace; top: number; left: number; width: number };
type Drag = { ids: readonly string[]; label: string; x: number; y: number; target?: Target };
type DragStore = StoreApi<{ drag: Drag | undefined }>;

/** How close to the table's top or bottom the pointer scrolls it, in pixels. */
const scrollEdge = 36;
/** How far past that edge the pointer scrolls fastest. */
const fastestAt = 160;

/**
 * Dragging a table's rows by their handles, a selected one with the others. `ordering` gets the
 * rows and their new place; Escape, or losing the pointer, drops them nowhere. `start` goes to the
 * handles, and is undefined while rows can't be dragged. `layer` shows the drag, and goes beside
 * the table.
 */
export function useRowDrag({
  apiRef,
  rows,
  selected,
  ordering,
}: {
  apiRef: GridApiRef;
  rows: readonly TrackTableRow[];
  selected: readonly string[];
  /** Undefined for a table whose rows never drag. */
  ordering: TrackTableOrdering | undefined;
}) {
  // Outside the table's state, as rendering the grid while its rows scroll sends it to the top.
  const [store] = useState<DragStore>(() => createStore(() => ({ drag: undefined })));
  const cancel = useRef<() => void>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  const start: StartDrag = (event, row) => {
    const root = apiRef.current?.rootElementRef?.current;
    if (event.button !== 0 || !root) return;
    const chosen = new Set(selected.includes(row.id) ? selected : [row.id]);
    // In the table's order, not the order they were selected in.
    const ids = rows.flatMap(({ id }) => (chosen.has(id) ? [id] : []));
    const label = ids.length === 1 ? row.title : `${ids.length} tracks`;
    // Keeps the pointer from selecting text.
    event.preventDefault();
    cancel.current?.();
    cancel.current = dragRows(event, {
      root,
      order: () => gridExpandedSortedRowIdsSelector(apiRef).map(String),
      onMove: (at) => store.setState({ drag: { ids, label, ...at } }),
      onEnd: (target) => {
        cancel.current = undefined;
        store.setState({ drag: undefined });
        if (target) ordering?.onMove(ids, target.to);
      },
    });
  };
  return { start: ordering?.movable ? start : undefined, layer: <DragLayer store={store} /> };
}

/**
 * Follows the pointer that pressed a handle, once it moves far enough to be a drag, until it drops
 * or gives up, scrolling the table at its edges. Returns how to give up.
 */
function dragRows(
  { pointerId, clientX: startX, clientY: startY }: ReactPointerEvent,
  {
    root,
    order,
    onMove,
    onEnd,
  }: {
    root: HTMLElement;
    /** The table's rows, in order, including those too far away to be drawn. */
    order: () => readonly string[];
    onMove: (at: Pick<Drag, "x" | "y" | "target">) => void;
    onEnd: (target?: Target) => void;
  },
): () => void {
  const scroller = root.querySelector(".MuiDataGrid-virtualScroller");
  const listeners = new AbortController();
  const { signal } = listeners;
  let pointer: { x: number; y: number } | undefined;
  let target: Target | undefined;
  let scrolled = scroller?.scrollTop;
  let last = performance.now();
  let frame = requestAnimationFrame(follow);

  function show() {
    if (!pointer) return;
    target = targetAt(root, order(), pointer.y);
    onMove({ ...pointer, target });
  }
  /** Scrolls while the pointer is near an edge, and finds the place again once anything scrolled. */
  function follow(now: number) {
    if (scroller && pointer) {
      const { top, bottom } = rowsArea(root);
      const above = top + scrollEdge - pointer.y;
      const below = pointer.y - (bottom - scrollEdge);
      const past = Math.min(Math.max(above, below, 0), fastestAt);
      if (past > 0) scroller.scrollTop += ((above > 0 ? -past : past) * (now - last)) / 64;
      if (scroller.scrollTop !== scrolled) show();
      scrolled = scroller.scrollTop;
    }
    last = now;
    frame = requestAnimationFrame(follow);
  }
  function end(dropped?: Target) {
    listeners.abort();
    cancelAnimationFrame(frame);
    onEnd(dropped);
  }
  const ours = (run: (event: PointerEvent) => void) => (event: PointerEvent) => {
    if (event.pointerId === pointerId) run(event);
  };
  window.addEventListener(
    "pointermove",
    ours(({ clientX, clientY }) => {
      if (!pointer && Math.hypot(clientX - startX, clientY - startY) <= dragDistance) return;
      pointer = { x: clientX, y: clientY };
      show();
    }),
    { signal },
  );
  window.addEventListener(
    "pointerup",
    ours(() => end(target)),
    { signal },
  );
  window.addEventListener(
    "pointercancel",
    ours(() => end()),
    { signal },
  );
  window.addEventListener("blur", () => end(), { signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      end();
    },
    { signal, capture: true },
  );
  return end;
}

/** Where the table shows its rows: below the column headers, which stay in place. */
function rowsArea(root: HTMLElement) {
  const box = (root.querySelector(".MuiDataGrid-virtualScroller") ?? root).getBoundingClientRect();
  const headers = root.querySelector(".MuiDataGrid-columnHeaders")?.getBoundingClientRect();
  return { top: headers?.bottom ?? box.top, bottom: box.bottom, left: box.left, width: box.width };
}

/** The place between two rows nearest to a height in the window. */
function targetAt(root: HTMLElement, order: readonly string[], y: number): Target | undefined {
  const { top, bottom, left, width } = rowsArea(root);
  const at = Math.min(Math.max(y, top), bottom - 1);
  const rows = [...root.querySelectorAll<HTMLElement>(".MuiDataGrid-row[data-id]")]
    .map((element) => ({ id: element.dataset.id!, box: element.getBoundingClientRect() }))
    .toSorted((a, b) => a.box.top - b.box.top);
  // Below the last row, or over its lower half, is after it. A row's panel is below the row.
  const row = rows.find(({ box }) => at < box.bottom) ?? rows.at(-1);
  if (!row) return undefined;
  const above = at < (row.box.top + row.box.bottom) / 2;
  const before = above ? row.id : order[order.indexOf(row.id) + 1];
  const line = above ? row.box.top : row.box.bottom;
  return {
    to: before === undefined ? "end" : { before },
    top: Math.min(Math.max(line, top), bottom),
    left,
    width,
  };
}

/** The widest the moving rows' name shows by the pointer. */
const labelWidth = 320;

/** What a drag shows: the moving rows dimmed, a line where they'd go, and their name by the pointer. */
function DragLayer({ store }: { store: DragStore }) {
  const ids = useStore(store, ({ drag }) => drag?.ids);
  if (!ids) return null;
  return (
    <Portal>
      <GlobalStyles
        styles={{
          "*": { cursor: "grabbing !important" },
          [ids.map((id) => `.MuiDataGrid-row[data-id="${id}"]`).join()]: {
            opacity: 0.4,
          },
        }}
      />
      <DragPointer store={store} />
    </Portal>
  );
}

function DragPointer({ store }: { store: DragStore }) {
  const drag = useStore(store, (state) => state.drag);
  if (!drag) return null;
  const { target, label, x, y } = drag;
  return (
    <>
      {target && (
        <Box
          style={{ top: target.top - 1.5, left: target.left, width: target.width }}
          sx={{
            position: "fixed",
            height: 3,
            borderRadius: 1,
            zIndex: "tooltip",
            bgcolor: "primary.main",
            pointerEvents: "none",
          }}
        />
      )}
      <Box
        // Beside the pointer, but inside the window.
        style={{
          left: `min(${x + 14}px, 100vw - ${labelWidth + 8}px)`,
          top: `min(${y + 10}px, 100vh - 44px)`,
        }}
        sx={{
          position: "fixed",
          zIndex: "tooltip",
          maxWidth: labelWidth,
          px: 1.25,
          py: 0.75,
          borderRadius: 1.5,
          boxShadow: 4,
          bgcolor: "background.paper",
          pointerEvents: "none",
        }}
      >
        <Typography variant="body2" noWrap>
          {label}
        </Typography>
      </Box>
    </>
  );
}
