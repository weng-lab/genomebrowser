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
import { UcscAnnotationDialog } from "./details";
import type { UcscAnnotationData } from "./fetch";
import { annotationColor, annotationLabel, duplicationShade } from "./presentation";
import type { UcscAnnotation, UcscAnnotationConfig } from "./schema";

type Props = TrackRendererProps<UcscAnnotationConfig, UcscAnnotationData>;
type Display = "dense" | "squish" | "pack" | "full";
const statusHeight = 16;

export function DenseUcscAnnotation(props: Props) {
  return <UcscAnnotationTrack {...props} display="dense" />;
}

export function SquishedUcscAnnotation(props: Props) {
  return <UcscAnnotationTrack {...props} display="squish" />;
}

export function PackedUcscAnnotation(props: Props) {
  return <UcscAnnotationTrack {...props} display="pack" />;
}

export function FullUcscAnnotation(props: Props) {
  return <UcscAnnotationTrack {...props} display="full" />;
}

function UcscAnnotationTrack({ data, ...props }: Props & { display: Display }) {
  return data.kind === "items" ? (
    <AnnotationRows {...props} items={data.items} />
  ) : (
    <AnnotationCoverage {...props} data={data} />
  );
}

function AnnotationRows({
  id,
  config,
  color,
  region,
  visibleRegion,
  width,
  items,
  display,
}: Omit<Props, "data"> & { items: UcscAnnotation[]; display: Display }) {
  const rowHeight = display === "squish" ? Math.max(1, config.rowHeight / 2) : config.rowHeight;
  const fontSize = Math.min(11, rowHeight * 0.75);
  const x = createGenomicXScale(region, width);
  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const conserved = config.dataset === "phastConsElements100way";
  const labelItems =
    (display === "pack" || display === "full") && (!conserved || config.showLabels !== false);
  const minimumScore = config.minimumScore ?? 0;
  const filteringByScore = conserved && minimumScore > 0;
  const shown = filteringByScore
    ? items.filter(
        (item) => item.dataset === "phastConsElements100way" && item.score >= minimumScore,
      )
    : items;
  const glyphs = shown.map((item, key) => {
    const start = x(item.start);
    const end = Math.max(start + 1, x(item.end));
    const name = annotationLabel(item);
    const visible = intersectsVisibleRegion(item, visibleRegion);
    const label =
      labelItems &&
      visible &&
      fontSize >= 7 &&
      (item.dataset !== "phastConsElements100way" || item.name)
        ? placeIntervalLabel(name, fontSize, { start, end }, viewport, { prefer: "left" })
        : undefined;
    return { item, key, start, end, name, label, visible };
  });
  const layout = layoutRows(glyphs, display, config.maxRows, config.shadeByScore);
  const height = trackHeightFromRowCount(layout.visibleRowCount, rowHeight);
  const message = layout.hiddenCount
    ? `${layout.hiddenCount.toLocaleString("en-US")} annotations omitted (row limit)`
    : undefined;
  useTrackHeight(id, height + (message ? statusHeight : 0));

  const { selected, select, close } = useFeatureSelection<UcscAnnotation>(config.url);
  const events = useFeatureEvents<UcscAnnotation, UcscAnnotationConfig>({ openDetails: select });

  return (
    <g>
      {layout.rows.map((row, index) => (
        <g key={row[0]?.key ?? "empty"} transform={`translate(0 ${index * rowHeight})`}>
          {row.map(({ item, key, start, end, name, label, visible }) => {
            const bounds = labeledBounds({ start, end, label });
            const fill = annotationColor(item, color, config.shadeByScore);
            return (
              <g key={key} {...(visible && events(item, name))}>
                {visible && (
                  <rect
                    x={bounds.start}
                    width={Math.max(4, bounds.end - bounds.start)}
                    height={rowHeight}
                    fill="transparent"
                  />
                )}
                <AnnotationGlyph
                  item={item}
                  start={start}
                  width={end - start}
                  height={rowHeight}
                  fill={fill}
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
                    fill="currentColor"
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
      {!glyphs.some(({ visible }) => visible) && (
        <TrackLabel anchor="center" y={height / 2} overflow="truncate">
          {filteringByScore && items.some((item) => intersectsVisibleRegion(item, visibleRegion))
            ? "No conserved elements in view meet the minimum BED score"
            : "No annotations in view"}
        </TrackLabel>
      )}
      {message && (
        <TrackLabel anchor="center" y={height + statusHeight / 2} overflow="truncate">
          {message}
        </TrackLabel>
      )}
      {selected && <UcscAnnotationDialog item={selected} onClose={close} />}
    </g>
  );
}

function AnnotationGlyph({
  item,
  start,
  width,
  height,
  fill,
}: {
  item: UcscAnnotation;
  start: number;
  width: number;
  height: number;
  fill: string;
}) {
  const top = height * 0.15;
  const body = height * 0.7;
  if (item.dataset === "gap" && item.bridge === "yes") {
    const half = (body - Math.min(1, body / 3)) / 2;
    return (
      <g pointerEvents="none" fill={fill}>
        <rect x={start} y={top} width={width} height={half} />
        <rect x={start} y={top + body - half} width={width} height={half} />
      </g>
    );
  }
  return <rect x={start} y={top} width={width} height={body} fill={fill} pointerEvents="none" />;
}

function layoutRows<
  T extends Parameters<typeof labeledBounds>[0] & { item: UcscAnnotation; visible: boolean },
>(glyphs: T[], display: Display, maxRows: number, shadeByScore?: boolean) {
  if (display === "dense") {
    // Paint greater identity and failed overlap checks over overlapping lower-priority duplications.
    const priority = ({ item }: T) => {
      if (item.dataset === "genomicSuperDups") return duplicationShade(item);
      return item.dataset === "phastConsElements100way" && shadeByScore ? item.score : 0;
    };
    return {
      rows: [glyphs.toSorted((a, b) => priority(a) - priority(b))],
      visibleRowCount: 1,
      hiddenCount: 0,
    };
  }
  const visible = (glyph: T) => glyph.visible;
  if (display === "full") return fullViewportRows(glyphs, visible, maxRows);

  const packed = packViewportRows(glyphs, labeledBounds, visible, { gap: 4 });
  return {
    rows: packed.rows.slice(0, maxRows),
    visibleRowCount: Math.min(packed.visibleRowCount, maxRows),
    hiddenCount: packed.rows
      .slice(maxRows)
      .reduce((total, row) => total + row.filter(visible).length, 0),
  };
}

function AnnotationCoverage({
  id,
  config,
  color,
  region,
  width,
  data,
}: Omit<Props, "data"> & { data: Exclude<UcscAnnotationData, { kind: "items" }> }) {
  // Indexed zoom bins summarize all scores, so they cannot honor a feature-level score filter.
  const filtered = config.dataset === "phastConsElements100way" && (config.minimumScore ?? 0) > 0;
  const bars = data.kind === "summary" && !filtered ? bigBedCoverage(data.bins) : [];
  const height = bars.length ? 34 : statusHeight;
  useTrackHeight(id, height);
  const x = createGenomicXScale(region, width);
  const max = bars.reduce((peak, bar) => Math.max(peak, bar.depth), 0) || 1;
  const message = filtered
    ? "Zoom in to apply the BED score filter"
    : data.kind === "zoom-in"
      ? "Zoom in to see annotations"
      : bars.length
        ? "Annotation density · zoom in for details"
        : "No annotations in view";
  return (
    <g>
      {bars.map(({ start, end, depth }) => {
        const barHeight = (depth / max) * (height - statusHeight);
        return (
          <rect
            key={`${start}:${end}`}
            x={x(start)}
            y={height - barHeight}
            width={Math.max(1, x(end) - x(start))}
            height={barHeight}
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
