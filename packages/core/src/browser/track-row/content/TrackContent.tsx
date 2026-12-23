import { memo, type ComponentType } from "react";
import { TrackRuntimeProvider } from "../../../modules/TrackRuntimeProvider";
import type { DrawnTrack, TrackRendererProps } from "../../../modules/types";
import type { MountedViewport } from "../../data/trackViewports";
import type { GenomicRegion } from "../../../genome/region";
import { useGenomeBrowser, useRegistry, useViewportEngine } from "../../state/browserContextState";
import { ErrorState } from "./ErrorState";
import { DeferredLoadingState, LoadingState } from "./LoadingState";

/** The parts of a track's data state the content needs to draw. */
export type TrackContentState =
  | { status: "loading" }
  | { status: "ready"; data: unknown; viewport?: MountedViewport }
  | { status: "error"; error: string };

export const TrackContent = memo(function TrackContent({
  track,
  dataState,
  visibleRegion,
  region,
  width,
  height,
}: {
  track: DrawnTrack;
  dataState: TrackContentState;
  visibleRegion: GenomicRegion;
  region: GenomicRegion;
  width: number;
  height: number;
}) {
  const registry = useRegistry();
  const viewport = useViewportEngine();
  const { useTrackStore } = useGenomeBrowser();

  if (dataState.status === "loading") {
    if (viewport) return <DeferredLoadingState width={width} height={height} />;
    return <LoadingState x={0} y={0} width={width} height={height} />;
  }
  if (dataState.status === "error") {
    return (
      <ErrorState message={`Track "${track.base.title || track.base.id}": ${dataState.error}`} />
    );
  }

  const module = registry.get(track.type);
  const Renderer = (dataState.viewport ?? module).render[track.base.display] as
    | ComponentType<TrackRendererProps<unknown, unknown>>
    | undefined;
  if (!Renderer) {
    return (
      <ErrorState message={`Display "${track.base.display}" is not supported by "${track.type}"`} />
    );
  }
  return (
    <TrackRuntimeProvider
      track={track}
      readMetadata={() => useTrackStore.getState().getTrack(track.base.id)?.metadata}
    >
      <Renderer
        id={track.base.id}
        config={track.config}
        color={track.base.color}
        data={dataState.data}
        visibleRegion={visibleRegion}
        region={region}
        width={width}
        height={height}
      />
    </TrackRuntimeProvider>
  );
});
