import { TrackLabel, type GenomicRegion } from "@weng-lab/genomebrowser";
import type { BigBedSummaryRecord } from "@weng-lab/genomic-reader";
import { bed12Blocks } from "../bigbed/bed12";
import type { ClinVarVariant } from "./fetch";

type CoveragePart = { start: number; end: number; mean: number; coveredFraction: number };

function intervalCoverage(records: ClinVarVariant[], viewport: GenomicRegion): CoveragePart[] {
  const events = records
    .flatMap((record) =>
      bed12Blocks(record).flatMap((block) => {
        const start = Math.max(block.start, viewport.start);
        const end = Math.min(block.end, viewport.end);
        return start < end
          ? [
              { base: start, delta: 1 },
              { base: end, delta: -1 },
            ]
          : [];
      }),
    )
    .sort((a, b) => a.base - b.base);

  const parts: CoveragePart[] = [];
  let depth = 0;
  let last = viewport.start;
  for (const { base, delta } of events) {
    if (base > last && depth > 0)
      parts.push({ start: last, end: base, mean: depth, coveredFraction: 1 });
    depth += delta;
    last = base;
  }
  return parts;
}

function summaryCoverage(summaries: BigBedSummaryRecord[]): CoveragePart[] {
  return summaries.flatMap((record) =>
    record.validCount > 0
      ? [
          {
            start: record.start,
            end: record.end,
            mean: record.mean,
            coveredFraction: record.validCount / (record.end - record.start),
          },
        ]
      : [],
  );
}

function pixelMeans(parts: CoveragePart[], viewport: GenomicRegion, bins: number) {
  const means = new Float64Array(bins);
  const span = viewport.end - viewport.start;
  let first = 0;
  for (let index = 0; index < bins; index++) {
    const start = viewport.start + Math.floor((index * span) / bins);
    const end = viewport.start + Math.floor(((index + 1) * span) / bins);
    while (first < parts.length && parts[first].end <= start) first++;
    let covered = 0;
    let sum = 0;
    for (let part = first; part < parts.length && parts[part].start < end; part++) {
      const segment = parts[part];
      const bases = Math.max(0, Math.min(end, segment.end) - Math.max(start, segment.start));
      const weight = bases * segment.coveredFraction;
      covered += weight;
      sum += weight * segment.mean;
    }
    if (covered > 0) means[index] = sum / covered;
  }
  return means;
}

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
  const bins = Math.max(1, Math.min(Math.floor(width), viewport.end - viewport.start));
  const parts =
    "records" in source
      ? intervalCoverage(source.records, viewport)
      : summaryCoverage(source.summaries);
  const means = pixelMeans(parts, viewport, bins);
  const maximum = means.reduce((max, value) => Math.max(max, value), 0);
  const binWidth = width / bins;
  const graphHeight = coverageHeight - 18;
  let path = "";
  for (const [index, value] of means.entries()) {
    if (value <= 0) continue;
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
