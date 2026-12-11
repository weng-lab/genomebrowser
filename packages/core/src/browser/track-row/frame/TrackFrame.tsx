import { useTheme } from "@mui/material/styles";
import { trackOverlayContext } from "../../track-overlay/context";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DrawnTrack } from "../../../modules/types";
import { useContextMenuStore, useRegistry } from "../../state/browserContextState";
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
    if (!contentGroupRef.current) {
      return;
    }
    return registerContentGroup(contentGroupRef.current, {
      x: contentX,
      width: limitsDrag ? contentWidth : undefined,
    });
  }, [contentWidth, contentX, limitsDrag, registerContentGroup]);

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    openContextMenu(track.base.id, { x: event.clientX, y: event.clientY });
  };

  return (
    <g
      data-track-id={track.base.id}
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
      />
      <g clipPath={`url(#${contentClipId})`} onContextMenu={handleContextMenu}>
        <g ref={contentGroupRef}>
          <g transform={`translate(0,${titleMargin})`}>
            <PanTrack panDrag={panDrag} width={contentWidth} height={track.base.height}>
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
      <g
        data-track-export-exclude=""
        transform={`translate(${gutterWidth},0)`}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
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
            ) {
              return;
            }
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
      {hover && (
        <rect
          data-track-export-exclude=""
          width={marginWidth + trackWidth}
          height={wrapperHeight}
          fill={track.base.color}
          fillOpacity={0.25}
          style={{ pointerEvents: "none" }}
        />
      )}
    </g>
  );
}
