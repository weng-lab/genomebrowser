import { TrackLabel } from "@weng-lab/genomebrowser";
import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "./coordinates";
import type { FeatureEvents } from "./featureEvents";

import { axisFontHeight } from "./bigLollyLayout";
import type { BigLollyDisplay } from "./bigLollyLayout";

type Lolly<T> = {
  item: T;
  start: number;
  value: number;
  size?: number;
  color: string;
  label: string;
};

const maxInteractiveItems = 5000;

/** Draws positioned circles from BigBed rows without depending on a data source or category model. */
export function BigLolly<T>({
  points,
  region,
  viewport,
  width,
  height,
  display,
  axis,
  radius,
  sizeScale = 1,
  stems = true,
  showAxisLabels = true,
  events,
}: {
  points: readonly Lolly<T>[];
  region: GenomicRegion;
  viewport: GenomicRegion;
  width: number;
  height: number;
  display: BigLollyDisplay;
  axis: { min: number; max: number; labels: readonly { value: number; label: string }[] };
  radius: number;
  sizeScale?: number;
  stems?: boolean;
  showAxisLabels?: boolean;
  events: (item: T, label: string, focusable: boolean) => FeatureEvents;
}) {
  const x = createGenomicXScale(region, width);
  const left = x(viewport.start);
  const filtered = points.filter(
    (point) =>
      point.start >= viewport.start &&
      point.start < viewport.end &&
      point.value >= axis.min &&
      point.value <= axis.max,
  );
  // UCSC prepends records on load and paints the resulting reverse source order.
  const glyphs = filtered.toReversed().map((point) => ({
    ...point,
    x: left + Math.floor(x(point.start + 0.5) - left),
    radius: point.size === undefined ? radius : Math.trunc((point.size * height * sizeScale) / 100),
  }));
  const interactive = glyphs.length <= maxInteractiveItems;
  if (display === "dense") {
    return (
      <g>
        {glyphs.map((glyph, index) => (
          <rect
            key={index}
            x={glyph.x}
            y={0}
            width={1}
            height={height}
            fill={glyph.color}
            {...(interactive ? events(glyph.item, glyph.label, true) : {})}
          />
        ))}
      </g>
    );
  }

  const largestRadius = glyphs.reduce((max, glyph) => Math.max(max, glyph.radius), radius);
  const margin = Math.min(largestRadius + 2, Math.floor((height - 1) / 2));
  const plotHeight = Math.max(0, height - 2 * margin - axisFontHeight);
  const y = (value: number) =>
    margin +
    plotHeight -
    Math.trunc((plotHeight * (value - axis.min)) / (axis.max - axis.min || 1));

  return (
    <g>
      {axis.labels.map(({ value }) => (
        <line key={value} x1={0} x2={width} y1={y(value)} y2={y(value)} stroke="rgb(150,150,150)" />
      ))}
      {showAxisLabels &&
        plotHeight >= 20 &&
        axis.labels.map(({ value, label }) => (
          <TrackLabel
            key={value}
            anchor="left"
            y={y(value)}
            variant="plain"
            fontSize={Math.min(10, Math.max(6, plotHeight / 5))}
          >
            {label}
          </TrackLabel>
        ))}
      {stems &&
        glyphs.map((glyph, index) => (
          <line
            key={index}
            x1={glyph.x}
            x2={glyph.x}
            y1={y(glyph.value)}
            y2={height}
            stroke="gray"
          />
        ))}
      {glyphs.map((glyph, index) => (
        <circle
          key={index}
          cx={glyph.x}
          cy={y(glyph.value)}
          r={Math.max(0.5, glyph.radius)}
          fill={glyph.color}
          stroke={display === "squish" ? undefined : "black"}
          {...(interactive ? events(glyph.item, glyph.label, true) : {})}
        />
      ))}
      {!interactive && (
        <TrackLabel anchor="top-right" overflow="truncate">
          Too many items for individual details. Zoom in or filter.
        </TrackLabel>
      )}
    </g>
  );
}
