"use client";

import {
  DndContext,
  DragOverlay,
  useDraggable,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { getEventCoordinates } from "@dnd-kit/utilities";
import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import { alpha } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { TrackBlock, TrackMoveDestination, TrackMoveSource } from "@weng-lab/genomebrowser";
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useDragSensors } from "../../../../shared/ui/dragSensors";
import { getTrackListDrop, type ListBlock, type TrackListDrop } from "../trackDrop";

export type TrackDragAreaProps = {
  /** The list's blocks, in order, as `getTrackBlocks` gives them. */
  blocks: readonly TrackBlock[];
  /** A track's or set's title. */
  title: (source: TrackMoveSource) => string;
  /** Called when a drag ends: with where to move `source`, or without when it stays. */
  onDrop: (source: TrackMoveSource, destination: TrackMoveDestination | undefined) => void;
  /** The list, whose rows drag with `useTrackDrag`. */
  children: ReactNode;
  /** No row drags, such as while a sort is shown before it is applied. */
  frozen?: boolean;
};

/** Whether the area's rows are frozen, which `useTrackDrag` reads. */
const FrozenContext = createContext(false);

/**
 * Drags Manage tracks' rows to move tracks and sets, as the browser's own drag does. It owns the
 * drag from start to drop: it measures the rows as laid out, marks where the pointer would put
 * the dragged row with a line, or a box around a row it would join, follows the pointer with
 * the row's title and what the drop does, and leaves the move to `onDrop`. The list scrolls
 * when the pointer nears its edges.
 */
export function TrackDragArea({
  blocks,
  title,
  onDrop,
  children,
  frozen = false,
}: TrackDragAreaProps) {
  const sensors = useDragSensors();
  const area = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<TrackMoveSource>();
  const [drop, setDrop] = useState<TrackListDrop | null>(null);
  const pointer = useRef(0);

  /** Where the pointer would put the dragged row, as the rows are laid out now. */
  const locate = (dragged: TrackMoveSource) => {
    const element = area.current;
    if (!element) return null;
    const origin = element.getBoundingClientRect().top;
    return getTrackListDrop(measure(element, blocks, title), dragged, pointer.current - origin);
  };

  // The mark changes only where the drop does, not with every pixel the pointer moves.
  const update = useEffectEvent(() => {
    if (!source) return;
    const next = locate(source);
    setDrop((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  });
  // The rows move under a still pointer as the list scrolls, so both update the mark.
  useEffect(() => {
    if (!source) return;
    const move = (event: MouseEvent | TouchEvent) => {
      const point = "touches" in event ? event.touches[0] : event;
      if (!point) return;
      pointer.current = point.clientY;
      update();
    };
    const scroll = () => update();
    window.addEventListener("mousemove", move, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("scroll", scroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("touchmove", move);
      document.removeEventListener("scroll", scroll, { capture: true });
    };
  }, [source]);

  const start = ({ active, activatorEvent }: DragStartEvent) => {
    const point =
      activatorEvent && "touches" in activatorEvent
        ? (activatorEvent as TouchEvent).touches[0]
        : (activatorEvent as MouseEvent | null);
    pointer.current = point?.clientY ?? 0;
    setSource(active.data.current as TrackMoveSource);
    setDrop(null);
  };
  const end = ({ active }: DragEndEvent) => {
    const dragged = active.data.current as TrackMoveSource;
    const final = locate(dragged);
    setSource(undefined);
    setDrop(null);
    onDrop(dragged, final?.destination);
  };
  const cancel = () => {
    setSource(undefined);
    setDrop(null);
  };
  // dnd-kit's own announcements name rows by id. The panel says where a dropped row went.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Moving ${title(active.data.current as TrackMoveSource)}.`,
    onDragOver: () => undefined,
    onDragEnd: () => undefined,
    onDragCancel: ({ active }) =>
      `${title(active.data.current as TrackMoveSource)} stayed in place.`,
  };

  return (
    <DndContext
      sensors={sensors}
      accessibility={{ announcements }}
      onDragStart={start}
      onDragEnd={end}
      onDragCancel={cancel}
    >
      <Box ref={area} sx={{ position: "relative" }}>
        <FrozenContext value={frozen}>{children}</FrozenContext>
        {drop ? <DropMarker marker={drop.marker} /> : null}
      </Box>
      {/* On the body, so no transformed ancestor, such as a sliding panel, offsets it. */}
      {source
        ? createPortal(
            <DragOverlay modifiers={overlayModifiers} dropAnimation={null}>
              <DragChip title={title(source)} label={drop?.label} />
            </DragOverlay>,
            document.body,
          )
        : null}
    </DndContext>
  );
}

/**
 * Makes a row drag with its track or set: spread `listeners` on the row's button, which takes
 * `ref`, and dim the row while `isDragging`. It doesn't drag while `disabled`, such as while it
 * is pinned, or while its area is frozen; `movable` says whether it can move.
 */
export function useTrackDrag(source: TrackMoveSource, disabled: boolean) {
  const frozen = use(FrozenContext);
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `${source.kind}:${source.id}`,
    data: source,
    disabled: disabled || frozen,
  });
  return { ref: setNodeRef, listeners, isDragging, movable: !disabled && !frozen };
}

/**
 * The list's blocks as laid out, in pixels down from `area`'s top. Rows name their track with
 * `data-drag-track` and set headers their set with `data-drag-set`; a set spans its list item.
 */
function measure(
  area: HTMLElement,
  blocks: readonly TrackBlock[],
  title: (source: TrackMoveSource) => string,
): ListBlock[] {
  const origin = area.getBoundingClientRect().top;
  const span = (element: Element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return { top: top - origin, bottom: bottom - origin };
  };
  const tagged = (attribute: string) =>
    new Map(
      [...area.querySelectorAll(`[${attribute}]`)].map((element) => [
        element.getAttribute(attribute)!,
        element,
      ]),
    );
  const tracks = tagged("data-drag-track");
  const sets = tagged("data-drag-set");
  return blocks.flatMap((block) => {
    if (!block.trackSet) {
      const row = tracks.get(block.id);
      return row
        ? [{ ...block, title: title({ kind: "track", id: block.id }), ...span(row), rows: [] }]
        : [];
    }
    const section = sets.get(block.id)?.closest("li");
    if (!section) return [];
    const rows = block.trackIds.flatMap((id) => {
      const row = tracks.get(id);
      return row ? [{ id, ...span(row) }] : [];
    });
    return [{ ...block, title: title({ kind: "set", id: block.id }), ...span(section), rows }];
  });
}

/** A line where the dragged row would go, inset inside a set, or a box around a row it joins. */
function DropMarker({ marker }: { marker: TrackListDrop["marker"] }) {
  const edge = marker.kind === "line" && marker.inset ? 12 : 4;
  return (
    <Box
      data-drop-marker={marker.kind}
      aria-hidden
      sx={[
        { position: "absolute", left: edge, right: edge, pointerEvents: "none", zIndex: 1 },
        marker.kind === "line"
          ? { top: marker.y - 1, height: 2, borderRadius: 1, bgcolor: "primary.main" }
          : (theme) => ({
              top: marker.top,
              height: marker.bottom - marker.top,
              border: 2,
              borderColor: "primary.main",
              borderRadius: 1.5,
              bgcolor: alpha(theme.palette.primary.main, theme.palette.action.selectedOpacity),
            }),
      ]}
    />
  );
}

/**
 * What follows the pointer, just under it, so the line or box it marks stays in view: the
 * dragged row's title, and what dropping it here would do.
 */
function DragChip({ title, label }: { title: string; label: string | undefined }) {
  return (
    <Paper
      elevation={6}
      sx={{
        width: "fit-content",
        maxWidth: "100%",
        display: "flex",
        flexDirection: "column",
        px: 1.5,
        py: 0.75,
        borderRadius: 1.5,
        cursor: "grabbing",
      }}
    >
      <Typography variant="body2" noWrap>
        {title}
      </Typography>
      {label ? (
        <Typography variant="caption" color="text.secondary" noWrap>
          {label}
        </Typography>
      ) : null}
    </Paper>
  );
}

/** Puts the chip's top just below the pointer, rather than over the row it left. */
const belowPointer: Modifier = ({ transform, activatorEvent, activeNodeRect }) => {
  const start = activatorEvent ? getEventCoordinates(activatorEvent) : null;
  if (!start || !activeNodeRect) return transform;
  return { ...transform, y: transform.y + start.y - activeNodeRect.top + POINTER_GAP };
};
const POINTER_GAP = 16;

const overlayModifiers = [restrictToVerticalAxis, belowPointer];
