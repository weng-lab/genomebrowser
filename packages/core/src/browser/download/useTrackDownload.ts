import { useEffect, useRef, useState } from "react";
import { useBrowserSvg } from "../svg/browserSvgState";
import { useDataController, useGenomeBrowser } from "../state/browserContextState";
import type { TrackStore } from "../state/trackStore";
import { createTrackSvg, saveTrackImage, svgToPng } from "./trackImage";
import { defined } from "../../invariants";

export type TrackImageFormat = "svg" | "png";

export type TrackDownloadOptions = {
  /** Include the first displayed ruler above the selected track. Defaults to false. */
  includeRuler?: boolean;
};

export type TrackDownload = {
  /** True while this hook is preparing an image. */
  isDownloading: boolean;
  /** Most recent failure, cleared when another download starts. */
  error: string | null;
  /** Selected track if it is a ruler, otherwise the first ruler in display order, or null. */
  rulerTrackId: string | null;
  /** Resolves true when a download is initiated, false on failure or cancellation. */
  download(this: void, format: TrackImageFormat, options?: TrackDownloadOptions): Promise<boolean>;
};

/** Export a rendered track in the nearest GenomeBrowser. */
export function useTrackDownload(trackId: string): TrackDownload {
  const svg = useBrowserSvg();
  const { useBrowserStore, useTrackStore } = useGenomeBrowser();
  const rulerTrackId = useTrackStore((state) => findRulerTrack(state, trackId));
  const dataController = useDataController();
  const active = useRef<{
    controller: AbortController;
    tracks: NonNullable<ReturnType<TrackStore["getTrack"]>>[];
  } | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Clears the last store's download state as its download is aborted.
    setIsDownloading(false);
    setError(null);
    const unsubscribe = useTrackStore.subscribe((next) => {
      const request = active.current;
      if (request?.tracks.some((track) => next.getTrack(track.base.id) !== track)) {
        request.controller.abort();
      }
    });
    return () => {
      unsubscribe();
      active.current?.controller.abort();
      active.current = null;
    };
  }, [trackId, svg, useBrowserStore, useTrackStore]);

  const download = async (format: TrackImageFormat, options: TrackDownloadOptions = {}) => {
    if (active.current) {
      return false;
    }
    const controller = new AbortController();
    active.current = { controller, tracks: [] };
    setIsDownloading(true);
    setError(null);
    try {
      if (format !== "svg" && format !== "png") {
        throw new Error("Choose SVG or PNG.");
      }
      const state = useTrackStore.getState();
      const track = state.getTrack(trackId);
      if (!track || !svg?.isConnected) {
        throw new Error("The track is not currently rendered.");
      }
      const rulerId = options.includeRuler ? findRulerTrack(state, trackId) : null;
      if (options.includeRuler && !rulerId) {
        throw new Error("Add a ruler track before including it in the image.");
      }
      const ids = rulerId && rulerId !== trackId ? [rulerId, trackId] : [trackId];
      active.current.tracks = ids.map((id) => defined(state.getTrack(id)));
      if (
        useBrowserStore.getState().isLoading ||
        ids.some((id) => dataController.getTrack(id).status === "loading")
      ) {
        throw new Error("Wait for the track to finish loading before downloading.");
      }
      if (ids.some((id) => dataController.getTrack(id).status === "error")) {
        throw new Error("Resolve the track data error before downloading.");
      }
      const { chromosome, start, end } = useBrowserStore.getState().region;
      const snapshot = createTrackSvg(svg, ids);
      const blob = format === "svg" ? snapshot.blob : await svgToPng(snapshot, controller.signal);
      controller.signal.throwIfAborted();
      const name = `${track.base.title || trackId}_${chromosome}_${start + 1}-${end}`
        .replaceAll(/[^a-zA-Z0-9._-]+/g, "_")
        .slice(0, 180);
      saveTrackImage(blob, `${name}.${format}`);
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Track download failed.");
      }
      return false;
    } finally {
      if (active.current?.controller === controller) {
        active.current = null;
      }
      setIsDownloading(active.current !== null);
    }
  };

  return { download, isDownloading, error, rulerTrackId };
}

function findRulerTrack(state: TrackStore, trackId: string): string | null {
  const selected = state.getTrack(trackId);
  if (selected && state.registry.get(selected.type).isRuler) {
    return trackId;
  }
  return (
    state.order.find((id) => {
      const track = state.getTrack(id);
      return track && state.registry.get(track.type).isRuler;
    }) ?? null
  );
}
