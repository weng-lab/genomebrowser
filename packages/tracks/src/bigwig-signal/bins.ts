import type { GenomicRegion } from "@weng-lab/genomebrowser";
import type { BigWigRecord } from "@weng-lab/genomic-reader";
import type { SignalPoint, YRange } from "../shared/signal";
import { signalExtent } from "../shared/signal";
import type { SignalConfig, SignalWindow } from "./schema";

export type SignalBin = SignalPoint & { raw: boolean; start: number; end: number };
type Statistics = {
  min: number;
  max: number;
  sum: number;
  count: number;
  matches: number;
  summary: boolean;
};

export function binSignals(
  records: readonly BigWigRecord[],
  region: GenomicRegion,
  width: number,
  window: SignalWindow,
): SignalBin[] {
  const count = Math.max(1, Math.floor(width));
  const basesPerBin = (region.end - region.start) / count;
  const bins = new Array<Statistics | undefined>(count);
  for (const record of records) {
    if (
      record.chromosome !== region.chromosome ||
      record.end <= region.start ||
      record.start >= region.end
    )
      continue;
    const summary = record.kind === "summary";
    const length = record.end - record.start;
    if (length <= 0 || (summary && record.validCount <= 0)) continue;
    const min = summary ? record.min : record.value;
    const max = summary ? record.max : record.value;
    const mean = summary ? record.sum / record.validCount : record.value;
    if (![min, max, mean].every(Number.isFinite)) continue;
    const start = Math.max(0, (record.start - region.start) / basesPerBin);
    const end = Math.min(count, (record.end - region.start) / basesPerBin);
    for (let x = Math.floor(start); x < Math.ceil(end); x++) {
      const overlap = Math.min(end, x + 1) - Math.max(start, x);
      const weight = summary
        ? overlap * basesPerBin * (record.validCount / length)
        : overlap * basesPerBin;
      const previous = bins[x];
      if (previous) {
        previous.min = Math.min(previous.min, min);
        previous.max = Math.max(previous.max, max);
        previous.sum += mean * weight;
        previous.count += weight;
        previous.matches++;
        previous.summary ||= summary;
      } else {
        bins[x] = { min, max, sum: mean * weight, count: weight, matches: 1, summary };
      }
    }
  }

  return Array.from({ length: count }, (_, x) => {
    const stats = bins[x];
    const location = {
      x,
      start: Math.floor(region.start + x * basesPerBin),
      end: Math.ceil(region.start + (x + 1) * basesPerBin),
    };
    if (!stats) return { ...location, min: null, max: null, raw: false };
    const raw = !stats.summary && stats.matches === 1;
    if (window === "extrema") return { ...location, min: stats.min, max: stats.max, raw };
    const value = window === "mean" ? stats.sum / stats.count : stats[window];
    return { ...location, min: value, max: value, raw };
  });
}

// Average adjacent rendered bins within each continuous run. Keep holes and the original
// values for hover rather than filling missing data or reporting smoothed values as measurements.
export function smoothBins(bins: SignalBin[], window: number): SignalBin[] {
  if (window < 2) return bins;
  return bins.map((bin, x) => {
    if (bin.min === null || bin.max === null) return bin;
    let { min, max } = bin;
    let count = 1;
    for (const direction of [-1, 1]) {
      const radius = direction === -1 ? Math.floor((window - 1) / 2) : Math.ceil((window - 1) / 2);
      for (let step = 1; step <= radius; step++) {
        const next = bins[x + direction * step];
        if (!next || next.min === null || next.max === null) break;
        min += next.min;
        max += next.max;
        count++;
      }
    }
    return { ...bin, min: min / count, max: max / count };
  });
}

export function signalRange(channels: readonly SignalBin[][], config: SignalConfig): YRange {
  const extent = signalExtent(channels);
  const automatic = { min: Math.min(0, extent.min), max: Math.max(0, extent.max) };
  if (automatic.min === automatic.max) automatic.max = 1;
  const override = config.yRange ?? config.defaultRange;
  const min = override?.min ?? automatic.min;
  const max = override?.max ?? automatic.max;
  return min < max ? { min, max } : automatic;
}
