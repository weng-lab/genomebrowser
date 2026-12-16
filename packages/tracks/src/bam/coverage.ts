import type { GenomicRegion } from "@weng-lab/genomebrowser";
import type { BamRecord } from "@weng-lab/genomic-reader";

import { binCoverageRuns, coverageRuns } from "../shared/coverage";
import type { CoverageBin, CoverageRun } from "../shared/coverage";

export type BamCoverageBin = CoverageBin & {
  kind: "coverage";
  strand: BamRecord["strand"];
  chromosome: string;
};

/** Only aligned blocks add depth. Deletions and skipped introns stay uncovered. */
function* alignedBlocks(records: readonly BamRecord[], chromosome: string) {
  for (const record of records) {
    if (record.chromosome !== chromosome) {
      continue;
    }
    for (const operation of record.cigar) {
      if (operation.op !== "M" && operation.op !== "=" && operation.op !== "X") {
        continue;
      }
      const start = record.start + operation.referenceOffset;
      yield { start, end: start + operation.length };
    }
  }
}

export function computeCoverageRuns(records: readonly BamRecord[], region: GenomicRegion) {
  return coverageRuns(alignedBlocks(records, region.chromosome), region);
}

export function binCoverage(
  runs: readonly CoverageRun[],
  region: GenomicRegion,
  width: number,
  strand: BamRecord["strand"],
): BamCoverageBin[] {
  return binCoverageRuns(runs, region, width).map((bin) => ({
    kind: "coverage",
    strand,
    chromosome: region.chromosome,
    ...bin,
  }));
}

/** The bin containing a genomic position, if any. */
export function findCoverageBin(bins: readonly BamCoverageBin[], position: number) {
  let low = 0;
  let high = bins.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const bin = bins[middle];
    if (position < bin.start) {
      high = middle - 1;
    } else if (position >= bin.end) {
      low = middle + 1;
    } else {
      return bin;
    }
  }
  return undefined;
}
