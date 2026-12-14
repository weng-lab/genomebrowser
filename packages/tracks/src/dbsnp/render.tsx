import { useMemo, useState } from "react";
import {
  TrackLabel,
  useInteraction,
  useTooltip,
  type TrackRendererProps,
} from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { trackHeightFromRowCount, useTrackHeight } from "../shared/layout";
import { DbSnpDetails } from "./details";
import type { DbSnpData } from "./fetch";
import { layoutVariants } from "./layout";
import { consequence, hasFilters } from "./presentation";
import type { DbSnpConfig, DbSnpDisplay, DbSnpVariant } from "./schema";

type Props = TrackRendererProps<DbSnpConfig, DbSnpData>;
const statusHeight = 16;

export function DenseDbSnp(props: Props) {
  return <DbSnpTrack {...props} display="dense" />;
}

export function SquishedDbSnp(props: Props) {
  return <DbSnpTrack {...props} display="squish" />;
}

export function PackedDbSnp(props: Props) {
  return <DbSnpTrack {...props} display="pack" />;
}

export function FullDbSnp(props: Props) {
  return <DbSnpTrack {...props} display="full" />;
}

function DbSnpTrack({ data, ...props }: Props & { display: DbSnpDisplay }) {
  if (data.kind === "variants") return <VariantRows {...props} data={data} />;
  return <DensityGraph {...props} data={data} />;
}

function VariantRows({
  id,
  config,
  data,
  region,
  visibleRegion,
  width,
  display,
}: Omit<Props, "data"> & {
  display: DbSnpDisplay;
  data: Extract<DbSnpData, { kind: "variants" }>;
}) {
  const rowHeight =
    display === "squish" ? Math.max(4, Math.floor(config.rowHeight / 2)) : config.rowHeight;
  const fontSize = Math.min(11, rowHeight * 0.7);
  const { rows, visibleRowCount, omitted } = useMemo(
    () => layoutVariants(data.items, config, display, region, visibleRegion, width, fontSize),
    [data.items, config, display, region, visibleRegion, width, fontSize],
  );
  const message = [
    omitted > 0 ? `${omitted.toLocaleString("en-US")} variants omitted (row limit)` : "",
    data.malformed > 0 ? `${data.malformed.toLocaleString("en-US")} malformed records skipped` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const rowTotal = trackHeightFromRowCount(visibleRowCount, rowHeight);
  useTrackHeight(id, rowTotal + (message ? statusHeight : 0));
  const interaction = useInteraction<DbSnpVariant>();
  const tooltip = useTooltip<DbSnpVariant, DbSnpConfig>();
  const { url } = config;
  const [selection, setSelection] = useState<{ url: string; item?: DbSnpVariant }>({ url });
  if (selection.url !== url) setSelection({ url });

  function select(item: DbSnpVariant) {
    tooltip.hide();
    if (interaction?.onClick) interaction.onClick(item);
    else setSelection({ url, item });
  }

  return (
    <g>
      {rows.map((row, index) => (
        <g key={row[0]?.key ?? "empty"} transform={`translate(0 ${index * rowHeight})`}>
          {row.map(({ item, key, glyphs, label, visible, start, end }) => {
            const color = consequence(item.maxFuncImpact).color;
            const hitStart = label ? label.x - label.width : start;
            return (
              <g
                key={key}
                role={visible ? "button" : undefined}
                aria-label={visible ? item.name : undefined}
                tabIndex={visible ? 0 : undefined}
                style={{ cursor: "pointer" }}
                onClick={() => select(item)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  event.stopPropagation();
                  select(item);
                }}
                onMouseEnter={(event) => {
                  interaction?.onHover?.(item);
                  tooltip.show(item, event);
                }}
                onMouseLeave={() => {
                  interaction?.onLeave?.(item);
                  tooltip.hide();
                }}
              >
                <rect x={hitStart} width={end - hitStart} height={rowHeight} fill="transparent" />
                {glyphs.map((glyph) => {
                  const height = Math.max(1, (rowHeight - 2) * glyph.height);
                  return (
                    <rect
                      key={`${glyph.start}:${glyph.end}:${glyph.height}:${glyph.opacity ?? 1}`}
                      x={glyph.start}
                      y={(rowHeight - height) / 2}
                      width={glyph.end - glyph.start}
                      height={height}
                      fill={color}
                      opacity={glyph.opacity}
                      pointerEvents="none"
                    />
                  );
                })}
                {label && (
                  <text
                    x={label.x}
                    y={rowHeight / 2}
                    textAnchor="end"
                    dominantBaseline="central"
                    fill={color}
                    fontSize={fontSize}
                    textLength={label.width}
                    lengthAdjust="spacingAndGlyphs"
                    pointerEvents="none"
                  >
                    {label.text}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      ))}
      {message && (
        <TrackLabel anchor="center" y={rowTotal + statusHeight / 2} overflow="truncate">
          {message}
        </TrackLabel>
      )}
      {selection.url === url && selection.item && (
        <DbSnpDetails item={selection.item} config={config} onClose={() => setSelection({ url })} />
      )}
    </g>
  );
}

function DensityGraph({
  id,
  config,
  data,
  region,
  width,
  color,
}: Omit<Props, "data"> & { data: Exclude<DbSnpData, { kind: "variants" }> }) {
  const filtered = hasFilters(config);
  const graph = data.kind === "density" && !filtered;
  const height = graph ? config.graphHeight : statusHeight;
  useTrackHeight(id, height);

  if (!graph) {
    const message = filtered
      ? "Zoom in to see filtered dbSNP variants"
      : "Zoom in to see dbSNP variants";
    return (
      <TrackLabel anchor="center" y={height / 2} overflow="truncate">
        {message}
      </TrackLabel>
    );
  }

  const x = createGenomicXScale(region, width);
  const bars = data.bins.map((bin) => ({
    start: bin.start,
    end: bin.end,
    value: config.graphAggregation === "max" ? bin.max : bin.sum / (bin.end - bin.start),
  }));
  const max = config.graphMaximum || Math.max(1, ...bars.map(({ value }) => value));
  const measure = config.graphAggregation === "max" ? "Peak" : "Mean";
  const graphHeight = height - statusHeight / 2;

  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- This is an inline SVG graph.
    <g role="img" aria-label={`${measure} dbSNP mapping depth`}>
      {bars.map(({ start, end, value }) => {
        const h = Math.min(1, value / max) * graphHeight;
        return (
          <rect
            key={`${start}:${end}`}
            x={x(start)}
            y={height - h}
            width={Math.max(1, x(end) - x(start))}
            height={h}
            fill={color}
          />
        );
      })}
      <TrackLabel anchor="left" y={statusHeight / 2} overflow="truncate">
        {`${measure} mapping depth · scale 0–${Number(max.toPrecision(3))}`}
      </TrackLabel>
    </g>
  );
}
