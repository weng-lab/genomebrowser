import { TrackLabel, type TrackRendererProps } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { bigBedCoverage } from "../shared/coverage";
import { useFeatureEvents } from "../shared/featureEvents";
import { useFeatureSelection } from "../shared/featureSelection";
import {
  fullViewportRows,
  labeledBounds,
  packViewportRows,
  placeIntervalLabel,
  trackHeightFromRowCount,
  useTrackHeight,
} from "../shared/layout";
import { intersectsVisibleRegion } from "../shared/viewport";
import { GwasDetails } from "./details";
import type { GwasAssociation, GwasConfig } from "./schema";
import type { GwasData } from "./source";

type Props = TrackRendererProps<GwasConfig, GwasData>;
type Display = "pack" | "full" | "squish" | "dense";
const statusHeight = 16;

export function PackedGwas(props: Props) {
  return <GwasTrack {...props} display="pack" />;
}

export function FullGwas(props: Props) {
  return <GwasTrack {...props} display="full" />;
}

export function SquishedGwas(props: Props) {
  return <GwasTrack {...props} display="squish" />;
}

export function DenseGwas(props: Props) {
  return <GwasTrack {...props} display="dense" />;
}

function GwasTrack({ data, ...props }: Props & { display: Display }) {
  if (data.kind === "items") return <AssociationRows {...props} items={data.items} />;
  return <GwasSummary {...props} data={data} />;
}

function AssociationRows({
  id,
  config,
  color,
  region,
  visibleRegion,
  width,
  items,
  display,
}: Omit<Props, "data"> & { items: GwasAssociation[]; display: Display }) {
  const rowHeight = display === "squish" ? Math.max(1, config.rowHeight / 2) : config.rowHeight;
  const fontSize = Math.min(11, rowHeight * 0.75);
  const x = createGenomicXScale(region, width);
  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const glyphs = items.map((item, key) => {
    const start = x(item.start);
    const end = Math.max(start + 1, x(item.end));
    const visible = intersectsVisibleRegion(item, visibleRegion);
    let label;
    if (visible && (display === "pack" || display === "full")) {
      const text = display === "full" && item.trait ? `${item.name} — ${item.trait}` : item.name;
      const shortened = text.length > 72 ? `${text.slice(0, 71)}…` : text;
      label =
        placeIntervalLabel(shortened, fontSize, { start, end }, viewport, { prefer: "left" }) ??
        placeIntervalLabel(item.name, fontSize, { start, end }, viewport, { prefer: "left" });
    }
    return { item, key, start, end, label, visible };
  });

  const layout = layoutAssociations(glyphs, display, config.maxRows);
  const featuresHeight = trackHeightFromRowCount(layout.visibleRowCount, rowHeight);
  const message = layout.hiddenCount
    ? `${layout.hiddenCount.toLocaleString("en-US")} associations omitted (row limit)`
    : undefined;
  useTrackHeight(id, featuresHeight + (message ? statusHeight : 0));

  const { selected, select, close } = useFeatureSelection<GwasAssociation>(config.url);
  const events = useFeatureEvents<GwasAssociation, GwasConfig>({ openDetails: select });

  return (
    <g>
      {layout.rows.map((row, rowIndex) => (
        <g key={row[0]?.key ?? "empty"} transform={`translate(0 ${rowIndex * rowHeight})`}>
          {row.map(({ item, key, start, end, label, visible }) => {
            const bounds = labeledBounds({ start, end, label });
            const hitWidth = Math.max(bounds.end - bounds.start, 4);
            return (
              <g
                key={key}
                {...(visible &&
                  events(item, item.trait ? `${item.name}, ${item.trait}` : item.name))}
              >
                {visible && (
                  <rect x={bounds.start} width={hitWidth} height={rowHeight} fill="transparent" />
                )}
                <rect
                  x={start}
                  y={rowHeight * 0.16}
                  width={end - start}
                  height={rowHeight * 0.68}
                  fill={color}
                  pointerEvents="none"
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
                    fill={color}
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
          No GWAS associations in view
        </TrackLabel>
      )}
      {message && (
        <TrackLabel anchor="center" y={featuresHeight + statusHeight / 2} overflow="truncate">
          {message}
        </TrackLabel>
      )}
      {selected && <GwasDetails item={selected} onClose={close} />}
    </g>
  );
}

function layoutAssociations<T extends Parameters<typeof labeledBounds>[0] & { visible: boolean }>(
  glyphs: readonly T[],
  display: Display,
  maxRows: number,
) {
  const isVisible = (glyph: T) => glyph.visible;
  if (display === "dense") {
    return { rows: [glyphs], visibleRowCount: Number(glyphs.some(isVisible)), hiddenCount: 0 };
  }
  if (display === "full") return fullViewportRows(glyphs, isVisible, maxRows);

  const packed = packViewportRows(glyphs, labeledBounds, isVisible, { gap: 4 });
  return {
    rows: packed.rows.slice(0, maxRows),
    visibleRowCount: Math.min(packed.visibleRowCount, maxRows),
    hiddenCount: packed.rows
      .slice(maxRows)
      .reduce((count, row) => count + row.filter(isVisible).length, 0),
  };
}

function GwasSummary({
  id,
  color,
  region,
  width,
  data,
}: Omit<Props, "data"> & { data: Exclude<GwasData, { kind: "items" }> }) {
  const bars = data.kind === "summary" ? bigBedCoverage(data.bins) : [];
  const height = bars.length > 0 ? 34 : statusHeight;
  useTrackHeight(id, height);
  const x = createGenomicXScale(region, width);
  const max = bars.reduce((peak, bar) => Math.max(peak, bar.depth), 0) || 1;
  const message =
    data.kind === "zoom-in"
      ? "Zoom in to see GWAS associations"
      : bars.length > 0
        ? "GWAS association density · zoom in for details"
        : "No GWAS associations in view";
  return (
    <g>
      {bars.map(({ start, end, depth }) => {
        const h = (depth / max) * (height - statusHeight);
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
