import { useSyncExternalStore, type ErrorInfo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { DrawnTrack } from "../../modules/types";
import type { GenomicRegion } from "../../genome/region";
import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { useDataController, useGenomeBrowser } from "../state/browserContextState";
import { getContentPlacement } from "../viewport/renderWindow";
import { ErrorState } from "./content/ErrorState";
import { TrackDragHandle } from "./reorder/TrackDragHandle";
import { TrackContent } from "./content/TrackContent";
import { TrackFrame } from "./frame/TrackFrame";
import type { TrackLayout } from "./layout/trackLayout";
import { useTrackStack } from "./trackStackContext";

const trackRenderErrorPrefix = "[genomebrowser] Track render error";

export function TrackRow({
  layout,
  visibleRegion,
}: {
  layout: TrackLayout;
  visibleRegion: GenomicRegion;
}) {
  const dataController = useDataController();
  const { marginWidth, trackWidth } = useTrackStack();
  const track = useDrawnTrack(layout);
  // Each row subscribes to its own entry, so one track's result renders only its row.
  const getDataState = () => dataController.getTrack(layout.id);
  const state = useSyncExternalStore(dataController.subscribe, getDataState, getDataState);

  if (!track) return null;

  const retained = state.status === "preview";
  const dataState = retained ? state.result : state;
  // Each track is placed from the region its own data covers.
  const region = dataState.status === "loading" ? visibleRegion : dataState.region;
  const placement = getContentPlacement(region, visibleRegion, trackWidth, marginWidth);

  const drawing = dataState.status === "ready" && dataState.viewport ? dataState : undefined;
  // Native marks and their hit surface share the original column coordinates
  // during a resize. Standard renderers keep laying out at the live width,
  // except while a retained drawing needs its original zoom and dimensions.
  const drawingWidth =
    drawing?.projectionWidth ??
    (retained
      ? getContentPlacement(region, state.result.view, state.result.trackWidth, marginWidth).width
      : placement.width);

  return (
    <TrackDragHandle track={track}>
      {(swapProps) => (
        <TrackFrame
          {...swapProps}
          track={track}
          y={layout.y}
          contentX={placement.x}
          contentWidth={placement.width}
          retained={retained}
          drawingWidth={drawingWidth}
          drawing={drawing}
          limitsDrag={dataState.status !== "loading"}
        >
          <RenderErrorBoundary
            fallback={
              <ErrorState message={`Track unavailable: ${track.base.title || track.base.id}`} />
            }
            onError={(error, info) => reportTrackRenderError(track, error, info)}
          >
            <TrackContent
              track={track}
              dataState={dataState}
              visibleRegion={retained ? state.result.view : visibleRegion}
              region={region}
              width={drawingWidth}
              height={track.base.height}
            />
          </RenderErrorBoundary>
        </TrackFrame>
      )}
    </TrackDragHandle>
  );
}

/**
 * The row's track without metadata. `useShallow` keeps the previous object while the parts the
 * row draws keep their identity, so a metadata edit doesn't render the row.
 */
function useDrawnTrack(layout: TrackLayout): DrawnTrack | undefined {
  const { useTrackStore } = useGenomeBrowser();
  return useTrackStore(
    useShallow((state) => {
      // After a reorder the store notifies before this row gets its new index. Finding the track
      // by ID then keeps the result, so the row doesn't redraw its content.
      const atIndex = state.tracks[layout.index];
      const track = atIndex?.base.id === layout.id ? atIndex : state.getTrack(layout.id);
      if (!track) return undefined;
      const { type, base, config, source, interaction } = track;
      return { type, base, config, source, interaction };
    }),
  );
}

function reportTrackRenderError(track: DrawnTrack, error: unknown, info: ErrorInfo) {
  console.error(trackRenderErrorPrefix, {
    track: {
      id: track.base.id,
      type: track.type,
      display: track.base.display,
      ...(track.base.title ? { title: track.base.title } : {}),
    },
    error,
    ...(info.componentStack ? { componentStack: info.componentStack } : {}),
  });
}
