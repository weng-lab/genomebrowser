import type { GenomicRegion } from "@weng-lab/genomebrowser";
import type { BigBedSummaryRecord } from "@weng-lab/genomic-reader";

type Interval = Pick<GenomicRegion, "start" | "end">;
export type CoverageRun = Interval & { depth: number };
export type CoverageBin = Interval & { mean: number; max: number };

/** Sweep clipped intervals into sorted runs of constant, nonzero depth. */
export function coverageRuns(blocks: Iterable<Interval>, region: GenomicRegion): CoverageRun[] {
  const deltas = new Map<number, number>();
  for (const block of blocks) {
    const start = Math.max(block.start, region.start);
    const end = Math.min(block.end, region.end);
    if (end <= start) {
      continue;
    }
    deltas.set(start, (deltas.get(start) ?? 0) + 1);
    deltas.set(end, (deltas.get(end) ?? 0) - 1);
  }

  const boundaries = [...deltas.keys()].sort((left, right) => left - right);
  const runs: CoverageRun[] = [];
  let depth = 0;
  for (let index = 0; index < boundaries.length - 1; index++) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    depth += deltas.get(start) ?? 0;
    if (depth === 0) {
      continue;
    }
    const previous = runs.at(-1);
    if (previous?.end === start && previous.depth === depth) {
      previous.end = end;
    } else {
      runs.push({ start, end, depth });
    }
  }
  return runs;
}

/**
 * Density includes uncovered bases. Keep the original count and mean as well
 * for tracks that report coverage and overlap separately.
 */
export function bigBedCoverage(
  summaries: readonly BigBedSummaryRecord[],
  aggregation: "mean" | "max" = "mean",
) {
  return summaries.flatMap(({ kind, start, end, validCount, sum, mean, max }) => {
    const span = end - start;
    if (!(span > 0 && validCount > 0)) {
      return [];
    }
    const depth = aggregation === "max" ? max : sum / span;
    if (!Number.isFinite(depth) || depth < 0) {
      return [];
    }
    return [{ kind, start, end, depth, span, validCount, mean }];
  });
}

/** Whole-base bins over sorted coverage runs, at most one per pixel and one per base. */
export function binCoverageRuns(
  runs: readonly CoverageRun[],
  region: GenomicRegion,
  width: number,
): CoverageBin[] {
  const span = region.end - region.start;
  const count = Math.min(span, Math.max(1, Math.floor(width)));
  const bins: CoverageBin[] = [];
  let first = 0;
  for (let index = 0; index < count; index++) {
    const start = region.start + Math.floor((index * span) / count);
    const end = region.start + Math.floor(((index + 1) * span) / count);
    while (first < runs.length && runs[first].end <= start) {
      first++;
    }
    let sum = 0;
    let max = 0;
    for (let next = first; next < runs.length && runs[next].start < end; next++) {
      const run = runs[next];
      const overlap = Math.min(end, run.end) - Math.max(start, run.start);
      if (overlap <= 0) {
        continue;
      }
      sum += overlap * run.depth;
      max = Math.max(max, run.depth);
    }
    bins.push({ start, end, mean: sum / (end - start), max });
  }
  return bins;
}
