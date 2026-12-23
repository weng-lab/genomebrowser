import Box from "@mui/material/Box";
import GlobalStyles from "@mui/material/GlobalStyles";
import Portal from "@mui/material/Portal";
import Typography from "@mui/material/Typography";
import type { useGridApiRef } from "@mui/x-data-grid-premium";
import { useState, type PointerEvent as ReactPointerEvent } from "react";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { MockSet, MockTrack } from "./data";
import { wholeSets, type Place } from "./order";
import { counted } from "./parts";

// MOCKUP ONLY: dragging tracks and sets to put them in order. MUI's own row dragging can't drop a
// set between two tracks, stops while any sort applies, and moves one row at a time.

/** Where a drop would go, and the line that shows it. */
type Target = { place: Place; top: number; left: number; right: number };
type DragState = { drag: Drag | undefined };
type Drag = { ids: ReadonlySet<string>; name: string; x: number; y: number; target?: Target };

/** How far a line inside a set starts from one outside it. */
const inset = 24;
/** How close to the table's top or bottom a drag scrolls it. */
const scrollEdge = 36;

export function useRowDrag({
  apiRef,
  tracks,
  sets,
  onPlace,
}: {
  apiRef: ReturnType<typeof useGridApiRef>;
  tracks: readonly MockTrack[];
  sets: readonly MockSet[];
  onPlace: (ids: ReadonlySet<string>, place: Place) => void;
}) {
  // Outside the table's state, as rendering the grid while its rows scroll sends it back to the top.
  const [store] = useState(() => createStore<DragState>(() => ({ drag: undefined })));
  const setDrag = (drag: Drag | undefined) => store.setState({ drag });

  function targetAt(y: number, ids: ReadonlySet<string>): Target | undefined {
    const root = apiRef.current?.rootElementRef?.current;
    if (!root) return undefined;
    const rowOf = (id: string) =>
      root.querySelector(`.MuiDataGrid-row[data-id="${CSS.escape(id)}"]`);
    const name = root.querySelector('[role="columnheader"][data-field="title"]');
    const left = (name ?? root).getBoundingClientRect().left + 14;
    const right = root.getBoundingClientRect().right;
    const at = (place: Place, top: number): Target => ({
      place,
      top,
      left: left + (place.setId ? inset : 0),
      right,
    });
    // What follows a track or set in the collection: the first track after it that isn't in it.
    const after = (last: MockTrack) =>
      tracks[tracks.findLastIndex((each) => each === last) + 1]?.id;

    const rows = [...root.querySelectorAll<HTMLElement>(".MuiDataGrid-row[data-id]")]
      .map((element) => ({ id: element.dataset.id!, box: element.getBoundingClientRect() }))
      .toSorted((a, b) => a.box.top - b.box.top);
    if (rows.length === 0) return undefined;
    const row = rows.find(({ box }) => y < box.bottom);
    if (!row) return at({}, rows.at(-1)!.box.bottom);
    const { box } = row;
    const down = (y - box.top) / box.height;
    const node = apiRef.current?.getRowNode(row.id);
    const track = tracks.find(({ id }) => id === row.id);
    const setId = track?.setId ?? (node?.type === "group" ? String(node.groupingKey) : undefined);
    if (!setId)
      return down < 0.5
        ? at({ before: row.id }, box.top)
        : at({ before: after(track!) }, box.bottom);

    const members = tracks.filter((each) => each.setId === setId);
    const beforeSet = (top: number) => at({ before: members[0].id }, top);
    const afterSet = (bottom: number) => at({ before: after(members.at(-1)!) }, bottom);
    // A set never goes inside another, so over one it goes to whichever side is nearer.
    if (wholeSets(tracks, ids).size > 0) {
      const boxes = members.flatMap(({ id }) => rowOf(id)?.getBoundingClientRect() ?? []);
      const index = rows.indexOf(row);
      const header = track
        ? rows.slice(0, index).findLast(({ id }) => !tracks.some((each) => each.id === id))
        : row;
      const top = header?.box.top ?? box.top;
      const bottom = boxes.at(-1)?.bottom ?? box.bottom;
      return y < (top + bottom) / 2 ? beforeSet(top) : afterSet(bottom);
    }
    if (track) {
      const next = members[members.indexOf(track) + 1]?.id;
      return down < 0.5
        ? at({ setId, before: track.id }, box.top)
        : at({ setId, before: next }, box.bottom);
    }
    if (down < 0.4) return beforeSet(box.top);
    if (node?.type === "group" && node.childrenExpanded)
      return at({ setId, before: members[0].id }, box.bottom);
    return down > 0.8 ? afterSet(box.bottom) : at({ setId }, box.bottom);
  }

  function start(event: ReactPointerEvent, ids: ReadonlySet<string>, name: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    const scroller = apiRef.current?.rootElementRef?.current?.querySelector(
      ".MuiDataGrid-virtualScroller",
    );
    let current: Drag = { ids, name, x: event.clientX, y: event.clientY };
    let frame = 0;
    const show = (x: number, y: number) => {
      current = { ...current, x, y, target: targetAt(y, ids) };
      setDrag(current);
    };
    const scroll = () => {
      const box = scroller?.getBoundingClientRect();
      if (scroller && box) {
        // Below the column headers, which stay in place.
        const above = box.top + 56 + scrollEdge - current.y;
        const below = current.y - (box.bottom - scrollEdge);
        const by = above > 0 ? -above : Math.max(0, below);
        if (by !== 0 && current.target) {
          scroller.scrollTop += by / 4;
          show(current.x, current.y);
        }
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (next: PointerEvent) => show(next.clientX, next.clientY);
    const stop = (place?: Place) => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape);
      setDrag(undefined);
      if (place) onPlace(ids, place);
    };
    const drop = () => stop(current.target?.place);
    const cancel = () => stop();
    const escape = ({ key }: KeyboardEvent) => key === "Escape" && stop();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape);
    frame = requestAnimationFrame(scroll);
  }

  return { start, overlay: <DragLayer store={store} tracks={tracks} sets={sets} /> };
}

/** What a drag shows: its line, a label by the pointer, and the moving rows dimmed. */
function DragLayer({
  store,
  tracks,
  sets,
}: {
  store: StoreApi<DragState>;
  tracks: readonly MockTrack[];
  sets: readonly MockSet[];
}) {
  const drag = useStore(store, (state) => state.drag);
  if (!drag?.target) return null;
  return (
    <Portal>
      <GlobalStyles
        styles={Object.fromEntries(
          [...drag.ids].map((id) => [
            `.MuiDataGrid-row[data-id="${CSS.escape(id)}"]`,
            { opacity: 0.4 },
          ]),
        )}
      />
      <DropLine target={drag.target} />
      <Box
        sx={{
          position: "fixed",
          zIndex: "tooltip",
          maxWidth: 320,
          px: 1.25,
          py: 0.75,
          borderRadius: 1.5,
          boxShadow: 4,
          bgcolor: "background.paper",
          pointerEvents: "none",
        }}
        style={{ left: drag.x + 14, top: drag.y + 10 }}
      >
        <Typography variant="body2" noWrap sx={{ textBoxTrim: "none" }}>
          {drag.name}
        </Typography>
        {joining(drag.target.place, drag.ids, tracks, sets).map((line) => (
          <Typography
            key={line}
            variant="caption"
            component="p"
            color="text.secondary"
            noWrap
            sx={{ textBoxTrim: "none" }}
          >
            {line}
          </Typography>
        ))}
      </Box>
    </Portal>
  );
}

function DropLine({ target: { top, left, right } }: { target: Target }) {
  return (
    <Box
      style={{ top: top - 1.5, left, width: right - left }}
      sx={{
        position: "fixed",
        height: 3,
        borderRadius: 1,
        zIndex: "tooltip",
        bgcolor: "primary.main",
        pointerEvents: "none",
      }}
    />
  );
}

/** What a drop changes besides the order: the sets tracks join and leave. */
function joining(
  { setId }: Place,
  ids: ReadonlySet<string>,
  tracks: readonly MockTrack[],
  sets: readonly MockSet[],
): string[] {
  const title = (id: string | undefined) => sets.find((set) => set.id === id)?.title;
  const whole = wholeSets(tracks, ids);
  const moving = tracks.filter(({ id }) => ids.has(id));
  if (setId) return moving.some((track) => track.setId !== setId) ? [`Into “${title(setId)}”`] : [];
  const left = new Set(moving.flatMap((each) => (each.setId ? [each.setId] : [])));
  return [...left].filter((id) => !whole.has(id)).map((id) => `Out of “${title(id)}”`);
}

export const dragName = (moving: readonly MockTrack[], set?: MockSet) =>
  set
    ? `${set.title} · ${counted(moving.length, "track")}`
    : moving.length === 1
      ? moving[0].title
      : counted(moving.length, "track");
