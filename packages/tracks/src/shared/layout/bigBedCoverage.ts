import type { BigBedSummaryRecord } from "@weng-lab/genomic-reader";

export type CoveragePart = { start: number; end: number; value: number };

export function bigBedCoverage(
  summaries: readonly BigBedSummaryRecord[],
  aggregation: "mean" | "max" = "mean",
): CoveragePart[] {
  return summaries.flatMap(({ start, end, validCount, sum, max }) => {
    if (!(end > start && validCount > 0)) return [];
    const value = aggregation === "max" ? max : sum / (end - start);
    return Number.isFinite(value) && value >= 0 ? [{ start, end, value }] : [];
  });
}
