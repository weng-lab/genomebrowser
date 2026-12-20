import { useTheme } from "@mui/material/styles";
import { trackOverlayContext } from "../../track-overlay/context";
import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DrawnTrack } from "../../../modules/types";
import {
  useContextMenuStore,
  useRegistry,
  useViewportEngine,
  useSettingsStore,
} from "../../state/browserContextState";
import { shownSettingsTrack } from "../../state/settingsStore";
import type { TrackResult } from "../../data/trackDataController";
import { createPreviewLayer } from "../../viewport/previewLayer";
import { PanTrack } from "./PanTrack";
import { TrackControls } from "./TrackControls";
import { getTrackTitleMargin, getTrackWrapperHeight } from "../layout/trackLayout";
import { useTrackStack } from "../trackStackContext";

export function TrackFrame({
  track,
  y,
  contentX,
  contentWidth,
  limitsDrag,
  retained,
  drawing,
  drawingWidth,
  onDragPointerDown,
  children,
}: {
  track: DrawnTrack;
  y: number;
  /** Where the content group sits before any drag. */
  contentX: number;
  contentWidth: number;
  /** Whether the content is loaded data that a drag must not scroll past. */
  limitsDrag: boolean;
  retained: boolean;
  drawingWidth: number;
  drawing?: Extract<TrackResult, { status: "ready" }>;
  onDragPointerDown?: (event: React.PointerEvent<SVGRectElement>) => void;
  children: React.ReactNode;
}) {
  const { marginWidth, gutterWidth, trackWidth, titleSize, registerContentGroup, panDrag } =
    useTrackStack();
  const controlWidth = marginWidth - gutterWidth;
  const theme = useTheme();
  const [overlayTarget, setOverlayTarget] = useState<SVGGElement | null>(null);
  const overlayContext = useMemo(
    () => ({ target: overlayTarget, width: trackWidth, height: track.base.height }),
    [overlayTarget, trackWidth, track.base.height],
  );
  const [hover, setHover] = useState(false);
  // The DOM's own enter and leave, not React's: React counts the controls' actions popup, a
  // portal, as inside them, and misses the leave when the popup closes under the pointer.
  const watchHover = useCallback((controls: SVGGElement) => {
    const enter = () => setHover(true);
    const leave = () => setHover(false);
    controls.addEventListener("mouseenter", enter);
    controls.addEventListener("mouseleave", leave);
    return () => {
      controls.removeEventListener("mouseenter", enter);
      controls.removeEventListener("mouseleave", leave);
    };
  }, []);
  const viewportEngine = useViewportEngine();
  const previewRef = useRef<SVGGElement>(null);
  const shieldRef = useRef<SVGRectElement>(null);
  const contentGroupRef = useRef<SVGGElement>(null);
  const wrapperHeight = getTrackWrapperHeight(track, titleSize);
  const compactControls = wrapperHeight < 80;
  const titleMargin = getTrackTitleMargin(track, titleSize);
  const contentClipId = useId();
  const openContextMenu = useContextMenuStore((state) => state.openContextMenu);
  // Lets a browser export leave rulers out without the track store.
  const isRuler = useRegistry().get(track.type).isRuler;

  // Registration owns the content transform so drag frames can move it without
  // a render. A layout effect paints a new position in the same frame as its data.
  useLayoutEffect(() => {
    if (!contentGroupRef.current) return;
    const layer =
      previewRef.current && shieldRef.current && drawing
        ? createPreviewLayer({
            content: contentGroupRef.current,
            group: previewRef.current,
            shield: shieldRef.current,
            overlay: overlayTarget,
            track,
            drawing,
            retained,
            scale: drawingWidth > 0 ? contentWidth / drawingWidth : 1,
          })
        : undefined;
    return registerContentGroup(contentGroupRef.current, {
      layer,
      stationary: !drawing,
      x: contentX,
      width: limitsDrag ? contentWidth : undefined,
    });
  }, [
    contentWidth,
    contentX,
    limitsDrag,
    registerContentGroup,
    drawing,
    drawingWidth,
    overlayTarget,
    retained,
    track,
  ]);

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    openContextMenu(track.base.id, { x: event.clientX, y: event.clientY });
  };

  return (
    <g
      data-track-id={track.base.id}
      aria-busy={viewportEngine && (retained || !limitsDrag) ? true : undefined}
      data-track-pending={viewportEngine && (retained || !limitsDrag) ? "" : undefined}
      data-track-ruler={isRuler ? "" : undefined}
      data-track-width={trackWidth}
      data-track-height={wrapperHeight}
      data-track-title-height={titleMargin}
      data-track-margin={marginWidth}
      transform={`translate(0,${y})`}
    >
      <defs>
        <clipPath id={contentClipId}>
          <rect x={marginWidth} y={titleMargin} width={trackWidth} height={track.base.height} />
        </clipPath>
      </defs>
      <rect
        x={marginWidth}
        y={0}
        width={trackWidth}
        height={wrapperHeight}
        fill="transparent"
        onContextMenu={handleContextMenu}
        style={viewportEngine ? { touchAction: "none" } : undefined}
      />
      <g clipPath={`url(#${contentClipId})`} onContextMenu={handleContextMenu}>
        <g ref={contentGroupRef}>
          <g transform={`translate(0,${titleMargin})`}>
            <PanTrack panDrag={panDrag} width={drawingWidth} height={track.base.height}>
              <trackOverlayContext.Provider value={overlayContext}>
                {children}
              </trackOverlayContext.Provider>
            </PanTrack>
          </g>
        </g>
        <g
          ref={setOverlayTarget}
          transform={`translate(${marginWidth},${titleMargin})`}
          pointerEvents="none"
        />
        {viewportEngine && (
          <>
            <g
              ref={previewRef}
              data-track-export-exclude=""
              transform={`translate(${marginWidth},${titleMargin})`}
              pointerEvents="none"
              aria-hidden="true"
              display="none"
            />
            <rect
              ref={shieldRef}
              data-track-export-exclude=""
              x={marginWidth}
              y={titleMargin}
              width={trackWidth}
              height={track.base.height}
              fill="transparent"
              display="none"
              style={{ cursor: "grab", touchAction: "none" }}
            />
          </>
        )}
      </g>
      <g
        data-export-title=""
        transform={`translate(${marginWidth},0)`}
        onContextMenu={handleContextMenu}
      >
        <PanTrack panDrag={panDrag} width={trackWidth} height={titleMargin}>
          <text
            fill="#000000"
            x={trackWidth / 2}
            y={titleSize / 2 + 5}
            fontSize={`${titleSize}px`}
            textAnchor="middle"
            alignmentBaseline="baseline"
          >
            {`${track.base.title} (${track.base.display})`}
          </text>
        </PanTrack>
      </g>
      <g data-track-export-exclude="" ref={watchHover} transform={`translate(${gutterWidth},0)`}>
        <rect
          x={0}
          y={0}
          width={controlWidth}
          height={wrapperHeight}
          fill={theme.palette.background.paper}
          data-track-drag-handle={track.base.id}
          role="button"
          aria-label={`Move or configure track ${track.base.title}`}
          tabIndex={0}
          onKeyDown={(event) => {
            if (
              event.key !== "Enter" &&
              event.key !== " " &&
              event.key !== "ContextMenu" &&
              !(event.shiftKey && event.key === "F10")
            )
              return;
            event.preventDefault();
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            openContextMenu(track.base.id, { x: rect.left, y: rect.top });
          }}
          onPointerDown={onDragPointerDown}
          style={{
            cursor: onDragPointerDown ? "grab" : "default",
            touchAction: onDragPointerDown ? "none" : "auto",
          }}
        />
        <rect
          x={0}
          y={0}
          width={2}
          height={wrapperHeight}
          stroke={theme.palette.divider}
          strokeWidth={0.5}
          fill={track.base.color}
          pointerEvents="none"
        />
        <TrackControls
          key={compactControls ? "compact" : "inline"}
          track={track}
          marginWidth={controlWidth}
          wrapperHeight={wrapperHeight}
          compact={compactControls}
        />
        <line
          stroke={theme.palette.divider}
          x1={controlWidth}
          x2={controlWidth}
          y1={0}
          y2={wrapperHeight}
          pointerEvents="none"
        />
      </g>
      <TrackShade
        trackId={track.base.id}
        color={track.base.color}
        hover={hover}
        width={marginWidth + trackWidth}
        height={wrapperHeight}
      />
    </g>
  );
}

/**
 * Shades a track in its color while its controls are hovered or its settings show. It reads
 * the settings itself, so opening them renders only the shade, not the track, and region-only
 * redraws of the track skip it.
 */
const TrackShade = memo(function TrackShade({
  trackId,
  color,
  hover,
  width,
  height,
}: {
  trackId: string;
  color: string;
  hover: boolean;
  width: number;
  height: number;
}) {
  const settingsShown = useSettingsStore((state) => shownSettingsTrack(state) === trackId);
  if (!hover && !settingsShown) return null;
  return (
    <rect
      data-track-export-exclude=""
      width={width}
      height={height}
      fill={color}
      fillOpacity={0.25}
      style={{ pointerEvents: "none" }}
    />
  );
});
