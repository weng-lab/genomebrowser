import { TrackLabel, type TrackRendererProps } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { bigBedCoverage } from "../shared/coverage";
import { useFeatureEvents } from "../shared/featureEvents";
import { useFeatureSelection } from "../shared/featureSelection";
import {
  fullViewportRows,
  intervalLabelGap,
  labeledBounds,
  packViewportRows,
  placeIntervalLabel,
  trackHeightFromRowCount,
  useTrackHeight,
} from "../shared/layout";
import { intersectsRegionIncludingInsertions } from "../shared/viewport";
import { DgvDetails } from "./details";
import { variantCategory, variantColor, variantId, variantType } from "./presentation";
import type { DgvConfig, DgvVariant } from "./schema";
import type { DgvData } from "./source";

type Props = TrackRendererProps<DgvConfig, DgvData>;
type Display = "dense" | "squish" | "pack" | "full";
const statusHeight = 16;

export const DenseDgv = (props: Props) => <DgvTrack {...props} display="dense" />;
export const SquishedDgv = (props: Props) => <DgvTrack {...props} display="squish" />;
export const PackedDgv = (props: Props) => <DgvTrack {...props} display="pack" />;
export const FullDgv = (props: Props) => <DgvTrack {...props} display="full" />;

function DgvTrack({ data, ...props }: Props & { display: Display }) {
  return data.kind === "items" ? (
    <VariantRows {...props} items={data.items} />
  ) : (
    <DgvSummary {...props} data={data} />
  );
}

function VariantRows({
  id,
  config,
  color,
  visibleRegion,
  region,
  width,
  display,
  items,
}: Omit<Props, "data"> & { display: Display; items: DgvVariant[] }) {
  const rowHeight = display === "squish" ? Math.max(1, config.rowHeight / 2) : config.rowHeight;
  const fontSize = Math.min(11, rowHeight * 0.75);
  const x = createGenomicXScale(region, width);
  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const showLabels = display === "full" || display === "pack";
  const glyphs = items.flatMap((item, key) => {
    if (config.variantFilter !== "all" && variantCategory(item) !== config.variantFilter) return [];
    const start = x(item.start);
    const end = Math.max(start + 1, x(item.end));
    const visible = intersectsRegionIncludingInsertions(item, visibleRegion);
    const label =
      visible && showLabels
        ? placeIntervalLabel(variantId(item), fontSize, { start, end }, viewport, {
            prefer: "left",
          })
        : undefined;
    return [{ item, key, start, end, visible, label }];
  });
  const layout = layoutVariants(glyphs, display, config.maxRows);
  const featuresHeight = trackHeightFromRowCount(layout.visibleRowCount, rowHeight);
  const omitted = layout.hiddenCount
    ? `${layout.hiddenCount.toLocaleString("en-US")} variants omitted (row limit)`
    : undefined;
  useTrackHeight(id, featuresHeight + (omitted ? statusHeight : 0));

  const { selected, select, close } = useFeatureSelection<DgvVariant>(config.url);
  const events = useFeatureEvents<DgvVariant, DgvConfig>({ openDetails: select });

  return (
    <g>
      {layout.rows.map((row, index) => (
        <g key={row[0]?.key ?? "empty"} transform={`translate(0 ${index * rowHeight})`}>
          {row.map(({ item, key, start, end, visible, label }) => {
            const hit = labeledBounds({ start, end, label });
            const fill = variantColor(item, config.colorMode, color);
            return (
              <g
                key={key}
                {...(visible && events(item, `${variantId(item)}, ${variantType(item)}`))}
              >
                {visible && (
                  <rect
                    x={hit.start}
                    width={Math.max(1, hit.end - hit.start)}
                    height={rowHeight}
                    fill="transparent"
                  />
                )}
                <VariantGlyph
                  item={item}
                  x={x}
                  start={start}
                  end={end}
                  height={rowHeight}
                  color={fill}
                />
                {label && (
                  <text
                    x={label.x}
                    y={rowHeight / 2}
                    textAnchor={label.anchor}
                    dominantBaseline="central"
                    fontSize={fontSize}
                    textLength={label.width}
                    lengthAdjust="spacingAndGlyphs"
                    fill={fill}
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
      {layout.visibleRowCount === 0 && (
        <TrackLabel anchor="center" y={rowHeight / 2} overflow="truncate">
          No DGV variants in view
        </TrackLabel>
      )}
      {omitted && (
        <TrackLabel anchor="center" y={featuresHeight + statusHeight / 2} overflow="truncate">
          {omitted}
        </TrackLabel>
      )}
      {selected && <DgvDetails item={selected} onClose={close} />}
    </g>
  );
}

function layoutVariants<T extends Parameters<typeof labeledBounds>[0] & { visible: boolean }>(
  glyphs: readonly T[],
  display: Display,
  maxRows: number,
) {
  const visible = (glyph: T) => glyph.visible;
  if (display === "dense") {
    return { rows: [glyphs], visibleRowCount: Number(glyphs.some(visible)), hiddenCount: 0 };
  }
  if (display === "full") return fullViewportRows(glyphs, visible, maxRows);

  const packed = packViewportRows(glyphs, labeledBounds, visible, { gap: intervalLabelGap });
  return {
    rows: packed.rows.slice(0, maxRows),
    visibleRowCount: Math.min(packed.visibleRowCount, maxRows),
    hiddenCount: packed.rows
      .slice(maxRows)
      .reduce((count, row) => count + row.filter(visible).length, 0),
  };
}

function VariantGlyph({
  item,
  x,
  start,
  end,
  height,
  color,
}: {
  item: DgvVariant;
  x: (position: number) => number;
  start: number;
  end: number;
  height: number;
  color: string;
}) {
  const y = height * 0.16;
  const markHeight = height * 0.68;
  if (item.kind !== "gold" || item.blockCount === 0) {
    return (
      <rect
        x={start}
        y={y}
        width={end - start}
        height={markHeight}
        fill={color}
        pointerEvents="none"
      />
    );
  }

  return (
    <g pointerEvents="none">
      <line x1={start} x2={end} y1={height / 2} y2={height / 2} stroke={color} />
      {item.chromStarts.slice(0, item.blockCount).map((offset, index) => {
        const size = item.blockSizes[index];
        if (!size || offset + size > item.end - item.start) return null;
        const begin = x(item.start + offset);
        const blockWidth = Math.max(1, x(item.start + offset + size) - begin);
        return (
          <rect
            key={offset}
            x={Math.min(begin, end - blockWidth)}
            y={y}
            width={blockWidth}
            height={markHeight}
            fill={color}
          />
        );
      })}
    </g>
  );
}

function DgvSummary({
  id,
  config,
  color,
  region,
  visibleRegion,
  width,
  data,
}: Omit<Props, "data"> & { data: Exclude<DgvData, { kind: "items" }> }) {
  const filtered = config.variantFilter !== "all";
  const bars = !filtered && data.kind === "summary" ? bigBedCoverage(data.bins) : [];
  const visibleBars = bars.filter(
    (bar) => bar.end > visibleRegion.start && bar.start < visibleRegion.end,
  );
  const peak = visibleBars.reduce((max, bar) => Math.max(max, bar.depth), 0);
  const graphHeight = peak > 0 ? 24 : 0;
  const height = statusHeight + graphHeight;
  const x = createGenomicXScale(region, width);
  useTrackHeight(id, height);
  const message =
    filtered || data.kind === "zoom-in"
      ? "Zoom in to see DGV variants"
      : graphHeight > 0
        ? "DGV variant density · zoom in for details"
        : "No DGV variants in view";
  return (
    <g>
      {graphHeight > 0 &&
        visibleBars.map(({ start, end, depth }) => {
          const h = (depth / peak) * graphHeight;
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
      <TrackLabel anchor="center" y={statusHeight / 2} overflow="truncate">
        {message}
      </TrackLabel>
    </g>
  );
}
