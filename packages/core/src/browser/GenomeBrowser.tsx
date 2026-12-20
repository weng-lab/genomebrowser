import type { CSSProperties, Ref } from "react";
import { BrowserCanvas } from "./BrowserCanvas";
import { TRACK_SET_GUTTER_WIDTH } from "./track-row/layout/trackLayout";
import { BrowserProvider } from "./state/BrowserContext";
import { TrackDragProvider } from "./track-row/reorder/TrackDragProvider";
import type { FeatureDetailsHost } from "./details/types";
import type { TrackSetSettingsHost, TrackSettingsHost } from "./settings/types";
import type { BrowserStoreInstance } from "./state/browserStore";
import type { TrackStoreInstance } from "./state/trackStore";
import { useContainerWidth } from "./viewport/useContainerWidth";

export type GenomeBrowserProps = {
  browserStore: BrowserStoreInstance;
  trackStore: TrackStoreInstance;
  /** Opt in to continuous SVG navigation and independent track interaction. Defaults to v1. */
  engine?: "v1" | "v2";
  /** Follow the container by default, or use the store's configured track width. */
  sizing?: "responsive" | "fixed";
  /** Magnification of the entire SVG. Must be finite and positive. */
  scale?: number;
  className?: string;
  style?: CSSProperties;
  /** Receives the browser's `<svg>` while it is rendered, such as for `exportBrowserImage`. */
  svgRef?: Ref<SVGSVGElement>;
  /**
   * Shows track settings in the host's elements, such as an app's side panel, instead of the
   * browser's window. A track's gear calls `onOpen`; each entry of `containers` then shows
   * that track's settings. Track set settings keep the window unless `trackSetSettings` is given.
   */
  trackSettings?: TrackSettingsHost;
  /**
   * Shows track set settings in the host's elements instead of the browser's window, as
   * `trackSettings` does for tracks. A track set's settings control calls `onOpen`.
   */
  trackSetSettings?: TrackSetSettingsHost;
  /**
   * Shows the details of a feature the user selects, such as a ClinVar variant, in the host's
   * elements instead of the track's own window. Selecting a feature calls `onOpen` with its
   * track's ID; each entry of `containers` then shows that track's last selected feature.
   */
  featureDetails?: FeatureDetailsHost;
};

export function GenomeBrowser({
  browserStore,
  trackStore,
  engine = "v1",
  sizing = "responsive",
  scale = 1,
  className,
  style,
  svgRef,
  trackSettings,
  trackSetSettings,
  featureDetails,
}: GenomeBrowserProps) {
  const useBrowserStore = browserStore;
  const useTrackStore = trackStore;
  const hasTrackSets = useTrackStore((state) => state.trackSets.length > 0);
  const gutterWidth = hasTrackSets ? TRACK_SET_GUTTER_WIDTH : 0;
  const marginWidth = useBrowserStore((state) => state.marginWidth);
  const configuredTrackWidth = useBrowserStore((state) => state.trackWidth);
  const { containerRef, width } = useContainerWidth(sizing === "responsive");

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new RangeError("GenomeBrowser scale must be a finite positive number.");
  }

  const trackWidth =
    sizing === "fixed"
      ? configuredTrackWidth
      : width === null
        ? null
        : Math.max(1, width / scale - marginWidth - gutterWidth);

  return (
    <div
      className={className ? `genomebrowser ${className}` : "genomebrowser"}
      ref={containerRef}
      style={{
        width:
          sizing === "fixed"
            ? (marginWidth + gutterWidth + configuredTrackWidth) * scale + 2
            : "100%",
        maxWidth: "100%",
        minWidth: 0,
        padding: 0,
        boxSizing: "border-box",
        border: "1px solid #ccc",
        overflowX: "auto",
        ...style,
      }}
    >
      <style>{":where(.genomebrowser) { font-family: system-ui, sans-serif; }"}</style>
      {trackWidth !== null && (
        <BrowserProvider
          engine={engine}
          browserStore={browserStore}
          trackStore={trackStore}
          trackWidth={trackWidth}
        >
          <TrackDragProvider>
            <BrowserCanvas
              trackWidth={trackWidth}
              gutterWidth={gutterWidth}
              scale={scale}
              svgRef={svgRef}
              trackSettings={trackSettings}
              trackSetSettings={trackSetSettings}
              featureDetails={featureDetails}
            />
          </TrackDragProvider>
        </BrowserProvider>
      )}
    </div>
  );
}
