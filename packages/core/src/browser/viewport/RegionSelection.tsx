import {
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { GenomicRegion } from "../../genome/region";
import { svgPoint } from "../../modules/utils/svg";
import type {
  BrowserSelectionMode,
  BrowserStoreInstance,
  SelectionHighlightStyle,
} from "../state/browserStore";

import { createHighlightId } from "./createHighlightId";
import { useGenomeBrowser, useIsInteractionBlocked } from "../state/browserContextState";

/** Shorter drags, in logical SVG units, are treated as clicks and select nothing. */
const MIN_SELECTION_WIDTH = 4;

type SelectionContext = {
  region: GenomicRegion;
  svg: SVGSVGElement | null;
  marginWidth: number;
  trackWidth: number;
  totalHeight: number;
  highlightStyle: SelectionHighlightStyle;
};
type SelectionView = SelectionContext & { mode: BrowserSelectionMode; disabled: boolean };
type Selection = {
  start: number;
  end: number;
  mode: "zoom" | "highlight";
  pointerId: number;
  context: SelectionContext;
};

export function RegionSelection({
  svg,
  marginWidth,
  trackWidth,
  totalHeight,
  region,
  children,
}: {
  svg: SVGSVGElement | null;
  marginWidth: number;
  trackWidth: number;
  totalHeight: number;
  region: GenomicRegion;
  children: ReactNode;
}) {
  const disabled = useIsInteractionBlocked();
  const { useBrowserStore } = useGenomeBrowser();
  const mode = useBrowserStore((state) => state.selectionMode);
  const highlightStyle = useBrowserStore((state) => state.selectionHighlight);
  const { selection, start } = useRegionSelection({
    browserStore: useBrowserStore,
    region,
    svg,
    marginWidth,
    trackWidth,
    totalHeight,
    highlightStyle,
    mode,
    disabled,
  });
  const guide = useRef<SVGLineElement | null>(null);
  const selectionActive = mode !== "pan" && !disabled;
  const validDimensions = hasValidDimensions({ marginWidth, trackWidth, totalHeight });

  return (
    <g
      onPointerDownCapture={(event) => {
        if (mode !== "pan" || !(event.target instanceof Element)) return;
        const target = event.target.closest('[data-genomebrowser-selection-mode="zoom"]');
        if (target && event.currentTarget.contains(target)) start(event, "zoom");
      }}
    >
      <rect
        fill="transparent"
        pointerEvents="all"
        width={validDimensions ? trackWidth : 0}
        height={validDimensions ? totalHeight : 0}
        x={validDimensions ? marginWidth : 0}
      />
      {children}
      {selectionActive && validDimensions && (
        <g data-track-export-exclude="">
          <rect
            data-selection-overlay=""
            x={marginWidth}
            width={trackWidth}
            height={totalHeight}
            fill="transparent"
            pointerEvents="all"
            style={{ cursor: "crosshair", touchAction: "none", userSelect: "none" }}
            onPointerDown={(event) => start(event, mode)}
            onPointerMove={(event) => {
              if (!svg || !guide.current) return;
              const point = svgPoint(svg, event.clientX, event.clientY);
              if (!point || !Number.isFinite(point.x)) return;
              guide.current.setAttribute("x1", String(point.x));
              guide.current.setAttribute("x2", String(point.x));
              guide.current.style.visibility = "visible";
            }}
            onPointerLeave={() => {
              if (guide.current) guide.current.style.visibility = "hidden";
            }}
            onPointerCancel={() => {
              if (guide.current) guide.current.style.visibility = "hidden";
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          />
          <line
            ref={guide}
            data-cursor-guide=""
            y1={0}
            y2={totalHeight}
            stroke="currentColor"
            strokeOpacity={0.6}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
            style={{ visibility: "hidden", display: selection ? "none" : undefined }}
          />
        </g>
      )}
      {selection && <SelectionPreview selection={selection} />}
    </g>
  );
}

function SelectionPreview({ selection }: { selection: Selection }) {
  const { region, marginWidth, trackWidth, totalHeight, highlightStyle } = selection.context;
  const selectedRegion = getSelectedRegion(selection, region, marginWidth, trackWidth);
  return (
    <g data-track-export-exclude="" pointerEvents="none">
      <rect
        data-region-selection=""
        fill={selection.mode === "highlight" ? highlightStyle.color : "#2563eb"}
        fillOpacity={0.18}
        stroke={selection.mode === "highlight" ? highlightStyle.color : "#2563eb"}
        strokeDasharray="4 3"
        x={Math.min(selection.start, selection.end)}
        y={0}
        width={Math.abs(selection.end - selection.start)}
        height={totalHeight}
      />
      <text x={Math.min(selection.start, selection.end) + 6} y={16} fontSize={12} fill="#172554">
        {selection.mode === "zoom" ? "Zoom" : "Highlight"} ·{" "}
        {(selectedRegion.end - selectedRegion.start).toLocaleString()} bp
      </text>
    </g>
  );
}

type SelectionOptions = SelectionView & { browserStore: BrowserStoreInstance };

/** Owns a zoom or highlight drag from pointer down through its commit or cancellation. */
function useRegionSelection(options: SelectionOptions) {
  const latest = useRef(options);
  // One instance keeps the native listeners and their selection across renders.
  const [machine] = useState(() => createRegionSelection(latest));
  // Native listeners must be gone before a changed context can receive input.
  useLayoutEffect(() => {
    latest.current = options;
    machine.cancelIfObsolete();
  });
  useLayoutEffect(() => machine.cancel, [machine]);
  const selection = useSyncExternalStore(
    machine.subscribe,
    machine.getSelection,
    machine.getSelection,
  );
  // Until the layout effect cancels an obsolete selection, render must not show it.
  return {
    selection: selection && isCurrent(selection, options) ? selection : null,
    start: machine.start,
  };
}

// Private implementation of one browser's region selection. Every input path reads and
// replaces the same selection here; React subscribes to it for the preview.
function createRegionSelection(latest: { current: SelectionOptions }) {
  let selection: Selection | null = null;
  let detach: (() => void) | null = null;
  const listeners = new Set<() => void>();

  function set(next: Selection | null) {
    selection = next;
    for (const listener of listeners) listener();
  }

  /** Ends the drag exactly once, removing its native listeners before anything else runs. */
  function finish() {
    const active = selection;
    if (!active) return null;
    detach?.();
    detach = null;
    set(null);
    return active;
  }

  function cancel() {
    finish();
  }

  function commit(active: Selection) {
    const { region, marginWidth, trackWidth, highlightStyle } = active.context;
    const selected = getSelectedRegion(active, region, marginWidth, trackWidth);
    const state = latest.current.browserStore.getState();
    if (active.mode === "zoom") state.setRegion(selected);
    else
      state.addHighlight({
        ...highlightStyle,
        id: createHighlightId(selected, state.highlights),
        region: selected,
      });
  }

  function move(event: PointerEvent) {
    const active = selection;
    if (!active || active.pointerId !== event.pointerId) return;
    const { svg, marginWidth, trackWidth } = active.context;
    if (!svg) return;
    const point = svgPoint(svg, event.clientX, event.clientY);
    if (!point || !Number.isFinite(point.x)) return;
    set({ ...active, end: Math.max(marginWidth, Math.min(marginWidth + trackWidth, point.x)) });
  }

  function up(event: PointerEvent) {
    if (selection?.pointerId !== event.pointerId) return;
    move(event);
    const completed = finish();
    if (completed && Math.abs(completed.end - completed.start) >= MIN_SELECTION_WIDTH)
      commit(completed);
  }

  function pointerCancel(event: PointerEvent) {
    if (selection?.pointerId === event.pointerId) cancel();
  }

  function keyDown(event: KeyboardEvent) {
    if (event.key === "Escape") cancel();
  }

  function listen() {
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", pointerCancel);
    document.addEventListener("keydown", keyDown);
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", pointerCancel);
      document.removeEventListener("keydown", keyDown);
      window.removeEventListener("blur", cancel);
    };
  }

  return {
    getSelection: () => selection,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    cancel,
    cancelIfObsolete() {
      if (selection && !isCurrent(selection, latest.current)) cancel();
    },
    /**
     * Starts a drag in `mode`. A ruler drag requests Zoom from Pan; the store applies that
     * synchronously, so the new mode renders together with the selection.
     */
    start(event: ReactPointerEvent<SVGElement>, mode: BrowserSelectionMode) {
      const { browserStore, mode: currentMode, disabled, ...context } = latest.current;
      const { svg, marginWidth, trackWidth } = context;
      if (disabled || mode === "pan" || !hasValidDimensions(context) || !svg) return;
      if (event.button !== 0 || event.isPrimary === false) return;
      const point = svgPoint(svg, event.clientX, event.clientY);
      if (
        !point ||
        !Number.isFinite(point.x) ||
        point.x < marginWidth ||
        point.x > marginWidth + trackWidth
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
      if (mode !== currentMode) browserStore.getState().setSelectionMode(mode);
      detach = listen();
      set({ start: point.x, end: point.x, mode, pointerId: event.pointerId, context });
    },
  };
}

/** Whether `selection` still belongs to what `view` renders; any change makes it obsolete. */
function isCurrent(selection: Selection, view: SelectionView) {
  const { context } = selection;
  return (
    !view.disabled &&
    selection.mode === view.mode &&
    context.region === view.region &&
    context.svg === view.svg &&
    context.marginWidth === view.marginWidth &&
    context.trackWidth === view.trackWidth &&
    context.totalHeight === view.totalHeight &&
    context.highlightStyle === view.highlightStyle
  );
}

function hasValidDimensions(
  dimensions: Pick<SelectionContext, "marginWidth" | "trackWidth" | "totalHeight">,
) {
  return [dimensions.marginWidth, dimensions.trackWidth, dimensions.totalHeight].every(
    (value) => Number.isFinite(value) && value > 0,
  );
}

function getSelectedRegion(
  selection: Selection,
  region: GenomicRegion,
  marginWidth: number,
  trackWidth: number,
): GenomicRegion {
  const span = region.end - region.start;
  const start = Math.max(
    region.start,
    Math.floor(
      region.start + ((Math.min(selection.start, selection.end) - marginWidth) / trackWidth) * span,
    ),
  );
  const end = Math.min(
    region.end,
    Math.max(
      start + 1,
      Math.ceil(
        region.start +
          ((Math.max(selection.start, selection.end) - marginWidth) / trackWidth) * span,
      ),
    ),
  );
  return { chromosome: region.chromosome, start, end };
}
