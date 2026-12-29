import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useMemo } from "react";
import {
  condenseMethylCChannels,
  generateLineGraph,
  generateSignal2,
  getMethylCRange,
} from "./helpers";
import { MirroredValueLabels } from "./MirroredValueLabels";
import { SignalHoverOverlay } from "../shared/signal";
import { viewportWidth } from "../shared/viewport";
import type { MethylCData, MethylCShowRows, MethylCTooltipItem } from "./types";
import type { MethylCConfig } from "./schema";

export function SplitMethylC({
  id,
  config,
  data,
  region,
  visibleRegion,
  width,
  height,
}: TrackRendererProps<MethylCConfig, MethylCData>) {
  const rendered = useMemo(
    () => condenseMethylCChannels(data, region, width),
    [data, region, width],
  );
  // Automatic scales follow what's on screen, as bigWig's do, not the off-screen margin
  // loaded for panning.
  const visible = useMemo(
    () => condenseMethylCChannels(data, visibleRegion, viewportWidth(region, visibleRegion, width)),
    [data, region, visibleRegion, width],
  );
  const half = height / 2;
  const methylRange = useMemo(
    () => getMethylCRange([visible[0], visible[1], visible[2], visible[4], visible[5], visible[6]]),
    [visible],
  );
  const effectiveRange = config.range || methylRange;
  const depthRange = useMemo(() => getMethylCRange([visible[3], visible[7]]), [visible]);
  // The depth line joins points across gaps, so with nothing on screen it would draw a line
  // between two off-screen points, clamped to the empty-view fallback scale.
  const depthVisible = useMemo(
    () => [visible[3], visible[7]].map((channel) => channel.some((point) => point.max !== null)),
    [visible],
  );
  const signals = useMemo(
    () => ({
      cpgPlus: generateSignal2(
        rendered[0],
        half,
        config.colors.cpg,
        false,
        effectiveRange,
        rendered[3],
        config.maskCpgByCoverage,
      ),
      chgPlus: generateSignal2(rendered[1], half, config.colors.chg, false, effectiveRange),
      chhPlus: generateSignal2(rendered[2], half, config.colors.chh, false, effectiveRange),
      depthPlus: depthVisible[0]
        ? generateLineGraph(rendered[3], half, config.colors.depth, false, depthRange)
        : null,
      cpgMinus: generateSignal2(
        rendered[4],
        half,
        config.colors.cpg,
        true,
        effectiveRange,
        rendered[7],
        config.maskCpgByCoverage,
      ),
      chgMinus: generateSignal2(rendered[5], half, config.colors.chg, true, effectiveRange),
      chhMinus: generateSignal2(rendered[6], half, config.colors.chh, true, effectiveRange),
      depthMinus: depthVisible[1]
        ? generateLineGraph(rendered[7], half, config.colors.depth, true, depthRange)
        : null,
    }),
    [
      config.colors,
      config.maskCpgByCoverage,
      depthRange,
      depthVisible,
      effectiveRange,
      half,
      rendered,
    ],
  );
  const showRows = useMemo<MethylCShowRows>(
    () => ({
      fwdCpg: !!config.urls.plusStrand.cpg.url,
      fwdChg: !!config.urls.plusStrand.chg.url,
      fwdChh: !!config.urls.plusStrand.chh.url,
      fwdDepth: !!config.urls.plusStrand.depth.url,
      revCpg: !!config.urls.minusStrand.cpg.url,
      revChg: !!config.urls.minusStrand.chg.url,
      revChh: !!config.urls.minusStrand.chh.url,
      revDepth: !!config.urls.minusStrand.depth.url,
    }),
    [config.urls],
  );
  const itemAt = (index: number | undefined) => ({
    tooltipValues: index === undefined ? [] : rendered.map((channel) => channel[index]),
    showRows,
  });
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      <g id={`${id}-plusStrand`}>
        {signals.chhPlus?.indicator}
        {signals.chgPlus?.indicator}
        {signals.cpgPlus?.indicator}
        {signals.chhPlus?.values}
        {signals.chgPlus?.values}
        {signals.cpgPlus?.values}
        {signals.depthPlus}
      </g>
      <g id={`${id}-minusStrand`} transform={`translate(0, ${half})`}>
        {signals.chhMinus?.indicator}
        {signals.chgMinus?.indicator}
        {signals.cpgMinus?.indicator}
        {signals.chhMinus?.values}
        {signals.chgMinus?.values}
        {signals.cpgMinus?.values}
        {signals.depthMinus}
      </g>
      <MirroredValueLabels
        height={height}
        range={effectiveRange}
        plus={[showRows.fwdCpg, showRows.fwdChg, showRows.fwdChh].some(Boolean)}
        minus={[showRows.revCpg, showRows.revChg, showRows.revChh].some(Boolean)}
      />
      <MirroredValueLabels
        height={height}
        range={depthRange}
        plus={showRows.fwdDepth}
        minus={showRows.revDepth}
        align="right"
        prefix="Depth "
      />
      <SignalHoverOverlay<MethylCTooltipItem, MethylCConfig>
        width={width}
        height={height}
        pointAt={(localX) => {
          const x = Math.max(0, Math.min(Math.floor(width) - 1, Math.floor(localX)));
          const item = itemAt(x);
          return { x, tooltip: item, interaction: item };
        }}
        itemOnLeave={itemAt}
      />
    </g>
  );
}
