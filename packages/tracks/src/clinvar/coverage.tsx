import { TrackLabel } from "@weng-lab/genomebrowser";
import type { GenomicRegion } from "@weng-lab/genomebrowser";
import type { BigBedSummaryRecord } from "@weng-lab/genomic-reader";
import { bigBedCoverage, binCoverageRuns, coverageRuns } from "../shared/coverage";
import { bed12Blocks } from "../bigbed/bed12";
import type { ClinVarVariant } from "./fetch";

export const coverageHeight = 64;

export function ClinVarCoverage({
  source,
  viewport,
  x,
  message,
}: {
  source: { records: ClinVarVariant[] } | { summaries: BigBedSummaryRecord[] };
  viewport: GenomicRegion;
  x: (base: number) => number;
  message: string;
}) {
  const start = x(viewport.start);
  const width = x(viewport.end) - start;
  const runs =
    "records" in source
      ? coverageRuns(source.records.flatMap(bed12Blocks), viewport)
      : bigBedCoverage(source.summaries);
  const bins = binCoverageRuns(runs, viewport, width);
  const maximum = bins.reduce((max, bin) => Math.max(max, bin.mean), 0);
  const binWidth = width / bins.length;
  const graphHeight = coverageHeight - 18;
  let path = "";
  for (const [index, { mean: value }] of bins.entries()) {
    if (value <= 0) {
      continue;
    }
    const height = Math.max(1, (value / maximum) * graphHeight);
    path += `M${start + binWidth * index},${coverageHeight}v-${height}h${binWidth}v${height}Z`;
  }
  return (
    <g aria-label="ClinVar coverage">
      <TrackLabel anchor="center" y={8} overflow="truncate">
        {message}
      </TrackLabel>
      <path d={path} fill="currentColor" data-coverage-max={maximum} />
    </g>
  );
}
