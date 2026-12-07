import { Fragment, useState, type ComponentType } from "react";
import {
  useInteraction,
  useTooltip,
  type GenomicRegion,
  type TrackRendererProps,
} from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { useRowLayout } from "../shared/layout";
import { intersectsVisibleRegion } from "../shared/viewport";
import { packViewportRows } from "../shared/layout/viewportRows";
import { renderDenseBigBedData, renderSquishBigBedData } from "./helpers";
import type { BigBedRow, RenderedBigBedRect } from "./types";
import type { BigBedConfig } from "./schema";

type BigBedMode = "dense" | "squish" | "pack" | "full";
type IntervalLabel = { text: string; x: number; anchor: "start" | "end"; width: number };
type Interval<Row extends BigBedRow> = RenderedBigBedRect<Row> & { label?: IntervalLabel };
type DetailsProps<Row> = { item: Row; onClose: () => void };

export function DenseBigBed<Row extends BigBedRow, Config extends BigBedConfig>(
  props: TrackRendererProps<Config, Row[]>,
) {
  return useBigBedIntervals(props, "dense");
}

export function SquishBigBed<Row extends BigBedRow, Config extends BigBedConfig>(
  props: TrackRendererProps<Config, Row[]>,
) {
  return useBigBedIntervals(props, "squish");
}

/** Draws BED intervals with the browser's row height, tooltip, and interaction handling. */
export function useBigBedIntervals<Row extends BigBedRow, Config extends BigBedConfig>(
  { id, config, color, data, visibleRegion, region, width }: TrackRendererProps<Config, Row[]>,
  mode: BigBedMode,
  Details?: ComponentType<DetailsProps<Row>>,
) {
  const fontSize = Math.min(10, config.rowHeight * 0.75);
  const packed = layoutBigBed(data, region, visibleRegion, width, fontSize, mode, !!Details);
  const { rowHeight, trackHeight } = useRowLayout(id, packed.visibleRowCount, config);
  const interaction = useInteraction<Row>();
  const tooltip = useTooltip<Row, Config>();
  const [selected, setSelected] = useState<Row>();
  const clickable = !!(Details || interaction?.onClick);

  function select(row: Row) {
    interaction?.onClick?.(row);
    if (Details) {
      tooltip.hide();
      setSelected(row);
    }
  }

  const occurrences = new Map<string, number>();
  function drawInterval({ row, start, end, color: itemColor, label }: Interval<Row>) {
    // Multiple annotations can have the same span and label, even on one track.
    const identity = JSON.stringify([row.chromosome, row.start, row.end, row.name, itemColor]);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return (
      <Fragment key={`${identity}:${occurrence}`}>
        <rect
          x={start}
          y={rowHeight * 0.2}
          width={Math.max(1, end - start)}
          height={rowHeight * 0.6}
          fill={itemColor ?? color}
          style={{ cursor: clickable ? "pointer" : "default" }}
          role={Details ? "button" : undefined}
          aria-label={Details ? row.name : undefined}
          tabIndex={Details ? 0 : undefined}
          onClick={() => select(row)}
          onKeyDown={
            Details
              ? (event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  event.stopPropagation();
                  select(row);
                }
              : undefined
          }
          onMouseEnter={(event) => {
            interaction?.onHover?.(row);
            tooltip.show(row, event);
          }}
          onMouseLeave={() => {
            interaction?.onLeave?.(row);
            tooltip.hide();
          }}
        />
        {label && (
          <text
            x={label.x}
            y={rowHeight / 2}
            textAnchor={label.anchor}
            dominantBaseline="central"
            fill="currentColor"
            fontSize={fontSize}
            pointerEvents="none"
          >
            {label.text}
          </text>
        )}
      </Fragment>
    );
  }

  const shapes = packed.rows.map((row) => row.map(drawInterval));
  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {mode === "dense"
        ? shapes[0]
        : shapes.map((row, index) => (
            <g key={row[0]?.key} transform={`translate(0,${index * rowHeight})`}>
              {row}
            </g>
          ))}
      {Details && selected && <Details item={selected} onClose={() => setSelected(undefined)} />}
    </g>
  );
}

function layoutBigBed<Row extends BigBedRow>(
  data: Row[],
  region: GenomicRegion,
  visibleRegion: GenomicRegion,
  width: number,
  fontSize: number,
  mode: BigBedMode,
  preserveItems: boolean,
): { rows: Interval<Row>[][]; visibleRowCount: number } {
  const x = createGenomicXScale(region, width);
  const visible = (row: Row) => intersectsVisibleRegion(row, visibleRegion);
  if (mode === "squish") return renderSquishBigBedData(data, x, visible);
  if (mode === "dense" && !preserveItems)
    return { rows: [renderDenseBigBedData(data, x)], visibleRowCount: 1 };

  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const items: Interval<Row>[] = data
    .filter((row) => intersectsVisibleRegion(row, region))
    .map((row) => {
      const start = Math.max(0, x(row.start));
      const end = Math.min(width, x(row.end));
      const label =
        mode !== "dense" && fontSize >= 7 && row.name
          ? placeLabel(row.name, fontSize, start, end, viewport)
          : undefined;
      return { row, start, end, label, color: row.color };
    });
  if (mode === "dense") return { rows: [items], visibleRowCount: 1 };
  if (mode === "full") {
    const shown = items.filter(({ row }) => visible(row));
    const overscan = items.filter(({ row }) => !visible(row));
    return { rows: [...shown, ...overscan].map((item) => [item]), visibleRowCount: shown.length };
  }
  return packViewportRows(
    items,
    ({ start, end, label }) => ({
      start: label?.anchor === "end" ? label.x - label.width : start,
      end: label?.anchor === "start" ? label.x + label.width : end,
    }),
    ({ row }) => visible(row),
    { gap: 4 },
  );
}

function placeLabel(
  text: string,
  fontSize: number,
  start: number,
  end: number,
  viewport: { start: number; end: number },
): IntervalLabel | undefined {
  const gap = 4;
  const width = text.length * fontSize * 0.65;
  if (end + gap + width <= viewport.end) return { text, x: end + gap, anchor: "start", width };
  if (start - gap - width >= viewport.start) return { text, x: start - gap, anchor: "end", width };
}
