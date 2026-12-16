import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { condenseSignalRecords, signalExtent } from "../shared/signal";
import type { SignalPoint } from "../shared/signal";
import { viewportWidth } from "../shared/viewport";
import type { BigWigData, YRange } from "./types";
import type { BigWigConfig, YRangeOverride } from "./schema";

export function getBigWigRange(points: SignalPoint[]): YRange {
  const { min, max } = signalExtent([points]);
  if (min === max) {
    if (min === 0) {
      return { min: 0, max: 1 };
    }
    return min < 0 ? { min, max: 0 } : { min: 0, max };
  }
  return { min, max };
}

export function resolveBigWigRange(automaticRange: YRange, override?: YRangeOverride): YRange {
  const range = {
    min: override?.min ?? automaticRange.min,
    max: override?.max ?? automaticRange.max,
  };
  return range.min < range.max ? range : automaticRange;
}

export function applyFillWithZero(points: SignalPoint[]) {
  for (const point of points) {
    if (point.min === null) {
      point.min = 0;
    }
    if (point.max === null) {
      point.max = 0;
    }
  }
}

export function getRenderedPoints(
  config: BigWigConfig,
  data: BigWigData,
  region: GenomicRegion,
  width: number,
) {
  const points = condenseSignalRecords(data, region, width);
  if (config.fillWithZero) {
    applyFillWithZero(points);
  }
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
  return resolveBigWigRange(getBigWigRange(points), config.yRange);
}
