import { formatDisplayRegion, type GenomicRegion } from "@weng-lab/genomebrowser";
import type { TrackTooltipRow } from "./trackTooltip";

const signalFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const bedScoreFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

const coordinateFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

/** Formats a finite signal consistently, including the shared missing-data label. */
export function formatSignalValue(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value)
    ? signalFormatter.format(value)
    : "No data";
}

/** Normalizes an optional BED value and caps numeric scores at two decimals. */
export function formatOptionalBedValue(value: number | string | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? bedScoreFormatter.format(value) : undefined;
  }
  if (value === undefined) return undefined;

  const text = value.trim();
  return text && text !== "." ? text : undefined;
}

/**
 * Formats a zero-based, half-open interval as one-based, inclusive positions, as the UCSC Genome
 * Browser displays them: `[100, 200)` becomes `101-200`.
 */
export function formatGenomicInterval(start: number, end: number, chromosome?: string) {
  if (chromosome) {
    return formatDisplayRegion({ chromosome, start, end });
  }
  return `${coordinateFormatter.format(start + 1)}-${coordinateFormatter.format(end)}`;
}

/** Common BED fields, omitting missing strand and score values. */
export function bedTooltipRows(
  item: GenomicRegion & { strand?: string; score?: number | string },
): TrackTooltipRow[] {
  const location = formatGenomicInterval(
    item.start,
    item.end,
    formatOptionalBedValue(item.chromosome),
  );
  const strand = formatOptionalBedValue(item.strand);
  const score = formatOptionalBedValue(item.score);
  const rows = [{ label: "Location", value: location }];
  if (strand) rows.push({ label: "Strand", value: strand });
  if (score) rows.push({ label: "Score", value: score });
  return rows;
}
