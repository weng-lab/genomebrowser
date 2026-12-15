import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { formatGenomicInterval, formatOptionalBedValue } from "../shared/tooltips";
import { intersectsVisibleRegion } from "../shared/viewport";
import type { FeatureEvents } from "../shared/featureEvents";
import type { BigBedRow } from "./types";

/** Overlapping or adjacent intervals of the same color share one dense hit target. */
export function denseBedRows<Row extends BigBedRow>(rows: readonly Row[]): Row[] {
  const rendered: Row[] = [];
  for (const row of rows.toSorted((a, b) => a.start - b.start)) {
    const previous = rendered.at(-1);
    if (!previous || row.start > previous.end || row.color !== previous.color) {
      rendered.push(row);
    } else {
      rendered[rendered.length - 1] = { ...previous, end: row.end };
    }
  }
  return rendered;
}

export function renderBedRow<Row extends BigBedRow>(
  rows: readonly Row[],
  x: (base: number) => number,
  events: FeatureEvents<Row>,
  {
    color,
    y,
    height,
    visibleRegion,
    labelPrefix,
  }: {
    color: string;
    y: number;
    height: number;
    visibleRegion: GenomicRegion;
    labelPrefix?: (row: Row) => string;
  },
) {
  return rows.map((row, index) => {
    const start = Math.max(0, x(row.start));
    const label =
      formatOptionalBedValue(row.name) ??
      (labelPrefix?.(row) ?? "") + formatGenomicInterval(row.start, row.end, row.chromosome);
    return (
      <rect
        key={`${row.start}-${row.end}-${index}`}
        x={start}
        y={y}
        width={Math.max(1, x(row.end) - start)}
        height={height}
        fill={row.color ?? color}
        {...events(row, label, intersectsVisibleRegion(row, visibleRegion))}
      />
    );
  });
}
