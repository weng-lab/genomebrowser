import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { condenseSignalRecords, signalExtent, type SignalPoint } from "../shared/signal";
import { viewportWidth } from "../shared/viewport";
import type { BigWigData, YRange } from "./types";
import type { BigWigConfig, YRangeOverride } from "./schema";

export function getBigWigRange(
  channels: readonly (readonly SignalPoint[])[],
  includeZero = false,
): YRange {
  const extent = signalExtent(channels);
  const min = includeZero ? Math.min(0, extent.min) : extent.min;
  const max = includeZero ? Math.max(0, extent.max) : extent.max;
  if (min === max) {
    if (min === 0) return { min: 0, max: 1 };
    return min < 0 ? { min, max: 0 } : { min: 0, max };
  }
  return { min, max };
}

export function resolveBigWigRange(automaticRange: YRange, override?: YRangeOverride): YRange {
  const min = override?.min ?? automaticRange.min;
  const max = override?.max ?? automaticRange.max;
  if (min < max) return { min, max };

  // If one bound is automatic, keep the other one and extend the automatic side.
  const span = automaticRange.max - automaticRange.min;
  if (override?.min !== undefined && override.max === undefined) {
    const upper = min + Math.max(span, Math.abs(min) * Number.EPSILON);
    if (Number.isFinite(upper)) return { min, max: upper };
  }
  if (override?.max !== undefined && override.min === undefined) {
    const lower = max - Math.max(span, Math.abs(max) * Number.EPSILON);
    if (Number.isFinite(lower)) return { min: lower, max };
  }
  return automaticRange;
}

export function applyFillWithZero(points: SignalPoint[]) {
  for (const point of points) {
    if (point.min === null) point.min = 0;
    if (point.max === null) point.max = 0;
  }
}

export function getRenderedPoints(
  config: BigWigConfig,
  data: BigWigData,
  region: GenomicRegion,
  width: number,
) {
  const points = condenseSignalRecords(data, region, width);
  if (config.fillWithZero) applyFillWithZero(points);
  return points;
}

export function getViewportRange(
  config: BigWigConfig,
  data: BigWigData,
  visibleRegion: GenomicRegion,
  region: GenomicRegion,
  width: number,
) {
  const visibleWidth = viewportWidth(region, visibleRegion, width);
  const points = getRenderedPoints(config, data, visibleRegion, visibleWidth);
  return resolveBigWigRange(getBigWigRange([points]), config.yRange ?? config.defaultRange);
}
