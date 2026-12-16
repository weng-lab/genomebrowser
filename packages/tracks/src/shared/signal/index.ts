import type { BigWigSummaryRecord, BigWigValueRecord } from "@weng-lab/genomic-reader";
import type { GenomicRegion } from "@weng-lab/genomebrowser";

import { intersectsVisibleRegion } from "../viewport";

export { SignalHoverOverlay } from "./SignalHoverOverlay";
export { createSignalScale, signalExtent, signalIntensity, type YRange } from "./scale";

export type SignalPoint = { x: number; min: number | null; max: number | null };

export function condenseSignalRecords(
  records: readonly (BigWigValueRecord | BigWigSummaryRecord)[],
  region: GenomicRegion,
  width: number,
): SignalPoint[] {
  const pixelWidth = Math.max(1, Math.floor(width));
  const points: SignalPoint[] = Array.from({ length: pixelWidth }, (_, x) => ({
    x,
    min: null,
    max: null,
  }));
  const regionWidth = region.end - region.start;
  if (regionWidth <= 0) {
    return points;
  }

  for (const record of records) {
    if (!intersectsVisibleRegion(record, region)) {
      continue;
    }

    const start = Math.max(record.start, region.start);
    const end = Math.min(record.end, region.end);
    if (start >= end) {
      continue;
    }

    const firstPixel = Math.max(0, Math.floor(((start - region.start) * pixelWidth) / regionWidth));
    const lastPixel = Math.min(
      pixelWidth - 1,
      Math.ceil(((end - region.start) * pixelWidth) / regionWidth) - 1,
    );
    if (firstPixel > lastPixel) {
      continue;
    }

    const min = record.kind === "value" ? record.value : record.min;
    const max = record.kind === "value" ? record.value : record.max;
    for (let x = firstPixel; x <= lastPixel; x += 1) {
      const point = points[x];
      point.min = point.min === null ? min : Math.min(point.min, min);
      point.max = point.max === null ? max : Math.max(point.max, max);
    }
  }

  return points;
}

export function getPointAtMouseX(points: readonly SignalPoint[], mouseX: number, width: number) {
  if (points.length === 0 || width <= 0) {
    return undefined;
  }
  return points[
    Math.max(0, Math.min(points.length - 1, Math.floor(mouseX * (points.length / width))))
  ];
}
export function hasSignalData(point: SignalPoint | undefined) {
  return point !== undefined && (point.min !== null || point.max !== null);
}

export function lighten(color: string, amount: number) {
  let hex = color.replaceAll(/[^0-9a-f]/gi, "");
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((value) => value + value)
      .join("");
  }
  if (hex.length < 6) {
    hex = "000000";
  }
  let next = "#";
  for (let i = 0; i < 3; i += 1) {
    const value = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    next += Math.round(Math.min(Math.max(0, value + amount * 255), 255))
      .toString(16)
      .padStart(2, "0");
  }
  return next;
}
