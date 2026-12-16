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
import type { MethylCData, MethylCShowRows, MethylCTooltipItem } from "./types";
import type { MethylCConfig } from "./schema";

export function SplitMethylC({
  id,
  config,
  data,
  region,
  width,
  height,
}: TrackRendererProps<MethylCConfig, MethylCData>) {
  const rendered = useMemo(
    () => condenseMethylCChannels(data, region, width),
    [data, region, width],
  );
  const half = height / 2;
  const methylRange = useMemo(
    () =>
      getMethylCRange([
        rendered[0],
        rendered[1],
        rendered[2],
        rendered[4],
        rendered[5],
        rendered[6],
      ]),
    [rendered],
  );
  const effectiveRange = config.range || methylRange;
  const depthRange = useMemo(() => getMethylCRange([rendered[3], rendered[7]]), [rendered]);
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
      depthPlus: generateLineGraph(rendered[3], half, config.colors.depth, false, depthRange),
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
      depthMinus: generateLineGraph(rendered[7], half, config.colors.depth, true, depthRange),
    }),
    [config.colors, config.maskCpgByCoverage, depthRange, effectiveRange, half, rendered],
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
