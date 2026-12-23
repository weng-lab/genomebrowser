import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import { TrackSetGutter } from "./track-row/TrackSetGutter";
import { TooltipOverlay } from "./tooltip/TooltipOverlay";
import { BrowserSvgContext } from "./svg/browserSvgState";
import { useGenomeBrowser, useTooltipStore, useViewportEngine } from "./state/browserContextState";
import { InteractionShield } from "./overlays/InteractionShield";
import { Highlights } from "./overlays/Highlights";
import { ContextMenuController } from "./overlays/ContextMenuController";
import { FeatureDetailsController } from "./overlays/FeatureDetailsController";
import { SettingsModalController } from "./overlays/SettingsModalController";
import type { FeatureDetailsHost } from "./details/types";
import type { TrackSetSettingsHost, TrackSettingsHost } from "./settings/types";
import { TrackStack } from "./track-row/TrackStack";
import { useTrackLayout } from "./track-row/layout/useTrackLayout";
import { RegionSelection } from "./viewport/RegionSelection";
import { useContentTransform } from "./viewport/useContentTransform";
import { ViewportCamera } from "./viewport/viewportCamera";
import { PanStatusContext, useBrowserPan } from "./viewport/useBrowserPan";

/** Owns the SVG layers and the layout shared by tracks and overlays. */
export function BrowserCanvas({
  trackWidth,
  gutterWidth,
  scale,
  svgRef: hostSvgRef,
  trackSettings,
  trackSetSettings,
  featureDetails,
}: {
  trackWidth: number;
  gutterWidth: number;
  scale: number;
  svgRef?: Ref<SVGSVGElement>;
  trackSettings?: TrackSettingsHost;
  trackSetSettings?: TrackSetSettingsHost;
  featureDetails?: FeatureDetailsHost;
}) {
  const { useBrowserStore } = useGenomeBrowser();
  const svgRef = useRef<SVGSVGElement>(null);
  // The SVG renders whenever this component does, so the host ref is never null while mounted.
  useImperativeHandle(hostSvgRef, () => svgRef.current as SVGSVGElement, []);
  const [svg, setSvg] = useState<SVGSVGElement | null>(null);
  // Publish the attached SVG after mount, preserving the existing attachment timing.
  useEffect(() => {
    setSvg(svgRef.current);
    return () => setSvg(null);
  }, []);
  const region = useBrowserStore((state) => state.region);
  const marginWidth = useBrowserStore((state) => state.marginWidth) + gutterWidth;
  const titleSize = useBrowserStore((state) => state.titleSize);
  const { trackLayouts, trackSetLayouts, totalHeight } = useTrackLayout(titleSize);
  const browserWidth = marginWidth + trackWidth;
  const {
    getContentOffset,
    registerContentGroup: registerLegacy,
    setContentOffset,
  } = useContentTransform({
    region,
    marginWidth,
    trackWidth,
  });
  const seamless = useViewportEngine();
  const dismiss = useTooltipStore((state) => state.dismissAll);
  const camera = useMemo(
    () => (seamless ? new ViewportCamera(useBrowserStore, dismiss) : null),
    [seamless, useBrowserStore, dismiss],
  );
  useLayoutEffect(() => {
    camera?.setGeometry({ region, width: trackWidth, margin: marginWidth });
  }, [camera, region, trackWidth, marginWidth, scale]);
  useLayoutEffect(() => {
    if (svg && camera) return camera.connect(svg);
  }, [camera, svg]);
  const registerContentGroup = camera?.registerContentGroup ?? registerLegacy;
  const panDrag = useBrowserPan({
    disabled: seamless,
    svg,
    browserStore: useBrowserStore,
    trackWidth,
    content: { getContentOffset, setContentOffset },
  });

  return (
    <PanStatusContext value={camera?.isMoving ?? panDrag.isDragging}>
      <BrowserSvgContext value={svg}>
        <svg
          // oxlint-disable-next-line genomebrowser/no-static-jsx-id -- Public SVG selector used by host integrations and tests.
          id="browserSVG"
          role="group"
          aria-label="Genome browser"
          ref={svgRef}
          viewBox={`0 0 ${browserWidth} ${totalHeight}`}
          width={browserWidth * scale}
          height={totalHeight * scale}
          style={{
            display: "block",
            background: "#ffffff",
            outline: "none",
            maxWidth: "none",
            // Browsers negotiate gestures on the outer SVG. Reserve horizontal
            // pans and pinch for v2 while letting one finger scroll the page.
            touchAction: seamless ? "pan-y" : undefined,
          }}
        >
          <RegionSelection
            svg={svg}
            marginWidth={marginWidth}
            trackWidth={trackWidth}
            totalHeight={totalHeight}
            region={region}
          >
            <Highlights
              type="filled"
              region={region}
              marginWidth={marginWidth}
              trackWidth={trackWidth}
              totalHeight={totalHeight}
              registerContentGroup={registerContentGroup}
            />
            <g>
              <TrackStack
                trackLayouts={trackLayouts}
                visibleRegion={region}
                marginWidth={marginWidth}
                gutterWidth={gutterWidth}
                trackWidth={trackWidth}
                registerContentGroup={registerContentGroup}
                panDrag={camera ? null : panDrag}
                titleSize={titleSize}
              />
            </g>
            <Highlights
              type="outlined"
              region={region}
              marginWidth={marginWidth}
              trackWidth={trackWidth}
              totalHeight={totalHeight}
              registerContentGroup={registerContentGroup}
            />
          </RegionSelection>
          <TooltipOverlay width={browserWidth} height={totalHeight} />
          <InteractionShield width={browserWidth} height={totalHeight} />
          {trackSetLayouts.map((layout) => (
            <TrackSetGutter key={layout.id} layout={layout} />
          ))}
        </svg>
        <ContextMenuController />
        <SettingsModalController
          trackSettings={trackSettings}
          trackSetSettings={trackSetSettings}
        />
        <FeatureDetailsController host={featureDetails} />
      </BrowserSvgContext>
    </PanStatusContext>
  );
}
