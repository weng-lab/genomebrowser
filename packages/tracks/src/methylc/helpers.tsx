import type { GenomicRegion } from "@weng-lab/genomebrowser";
import {
  condenseSignalRecords,
  lighten,
  signalExtent,
  signalIntensity,
  type SignalPoint,
  type YRange,
} from "../shared/signal";
import type { MethylCData } from "./types";
export function condenseMethylCChannels(data: MethylCData, region: GenomicRegion, width: number) {
  return data.map((channel) =>
    channel.length > 0 ? condenseSignalRecords(channel, region, width) : [],
  );
}
/** Methylation fractions and read depth start at zero, so the lowest visible value keeps its height. */
export function getMethylCRange(channels: SignalPoint[][]): YRange {
  const extent = signalExtent(channels);
  const min = Math.min(0, extent.min);
  const max = Math.max(0, extent.max);
  return min < max ? { min, max } : { min: 0, max: 1 };
}
function normalize(point: SignalPoint, range: YRange, height: number, inverted: boolean) {
  const normalized = signalIntensity(point.max ?? range.min, range);
  return { x: point.x, y: inverted ? normalized * height : height - normalized * height };
}
export function generateSignal2(
  data: SignalPoint[],
  height: number,
  color: string,
  inverted = false,
  customRange?: YRange,
  coverageData?: SignalPoint[],
  requireCoverage = false,
) {
  if (!data.length) return null;
  const range = customRange || getMethylCRange([data]);
  if (range.max - range.min <= 0) return null;
  const startY = inverted ? 0 : height;
  let path = `M 0 ${startY}`;
  let indicator = `M 0 ${startY}`;
  data.forEach((point, index) => {
    const coverage = coverageData?.[index];
    if (
      point.min === null ||
      point.max === null ||
      (requireCoverage &&
        (coverage?.max === null || coverage?.max === undefined || coverage.max <= 0))
    )
      return;
    const n = normalize(point, range, height, inverted);
    indicator += ` L ${point.x} ${startY} L ${n.x} ${inverted ? height : 0} L ${n.x + 1} ${inverted ? height : 0} L ${point.x + 1} ${startY}`;
    path += ` L ${point.x} ${startY} L ${n.x} ${n.y} L ${n.x + 1} ${n.y} L ${point.x + 1} ${startY}`;
  });
  return {
    indicator: <path d={indicator} fill={lighten(color, 0.25)} fillOpacity={1} />,
    values: <path d={path} fill={color} />,
  };
}
export function generateLineGraph(
  data: SignalPoint[],
  height: number,
  color: string,
  inverted = false,
  customRange?: YRange,
) {
  if (!data.length) return null;
  const range = customRange || getMethylCRange([data]);
  if (range.max - range.min <= 0) return null;
  let path = "";
  for (const point of data) {
    if (point.min === null || point.max === null) continue;
    const n = normalize(point, range, height, inverted);
    path += path ? ` L ${n.x} ${n.y}` : `M ${n.x} ${n.y}`;
  }
  return path ? <path d={path} stroke={color} fill="none" strokeWidth="1" /> : null;
}
