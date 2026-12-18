import { TrackLabel, type GenomicRegion, type TrackRendererProps } from "@weng-lab/genomebrowser";
import type { ReactNode } from "react";
import { createGenomicXScale } from "./coordinates";
import { useFeatureEvents } from "./featureEvents";
import { useFeatureSelection } from "./featureSelection";
import {
  labeledBounds,
  placeIntervalLabel,
  trackHeightFromRowCount,
  useTrackHeight,
} from "./layout";
import { layoutIntervalRows, type IntervalDisplay } from "./layout/intervalRows";
import { intersectsRegionIncludingInsertions, intersectsVisibleRegion } from "./viewport";

type RowConfig = { url: string; rowHeight: number; maxRows: number };
type Interval = Pick<GenomicRegion, "chromosome" | "start" | "end">;
type GlyphProps<Item> = {
  item: Item;
  x: (position: number) => number;
  start: number;
  end: number;
  height: number;
  color: string;
};

const statusHeight = 16;

export function IntervalTrackRows<Item extends Interval, Config extends RowConfig>({
  id,
  config,
  color,
  region,
  visibleRegion,
  width,
  items,
  display,
  featureLabel,
  accessibleName,
  featureColor,
  renderGlyph,
  renderDetails,
  includeBoundaryInsertions = false,
  allowInteriorLabels = false,
  minHitWidth = 4,
  emptyMessage,
  itemPlural,
}: Omit<TrackRendererProps<Config, Item[]>, "data" | "height"> & {
  items: Item[];
  display: IntervalDisplay;
  featureLabel: (item: Item, display: IntervalDisplay) => readonly string[];
  accessibleName: (item: Item) => string;
  featureColor?: (item: Item, color: string) => string;
  renderGlyph?: (props: GlyphProps<Item>) => ReactNode;
  renderDetails: (item: Item, close: () => void) => ReactNode;
  includeBoundaryInsertions?: boolean;
  allowInteriorLabels?: boolean;
  minHitWidth?: number;
  emptyMessage: string;
  itemPlural: string;
}) {
  const rowHeight = display === "squish" ? Math.max(1, config.rowHeight / 2) : config.rowHeight;
  const fontSize = Math.min(11, rowHeight * 0.75);
  const x = createGenomicXScale(region, width);
  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const intersects = includeBoundaryInsertions
    ? intersectsRegionIncludingInsertions
    : intersectsVisibleRegion;
  const showLabels = display === "pack" || display === "full";
  const glyphs = items.map((item, key) => {
    const start = x(item.start);
    const end = Math.max(start + 1, x(item.end));
    const visible = intersects(item, visibleRegion);
    let label;
    if (visible && showLabels) {
      for (const text of featureLabel(item, display)) {
        label = placeIntervalLabel(text, fontSize, { start, end }, viewport, {
          prefer: "left",
          allowInterior: allowInteriorLabels,
        });
        if (label) break;
      }
    }
    return { item, key, start, end, visible, label };
  });
  const { rows, visibleRowCount, hiddenCount } = layoutIntervalRows(
    glyphs,
    display,
    config.maxRows,
  );
  const featuresHeight = trackHeightFromRowCount(visibleRowCount, rowHeight);
  useTrackHeight(id, featuresHeight + (hiddenCount ? statusHeight : 0));

  const { selected, select, close } = useFeatureSelection<Item>(config.url);
  const events = useFeatureEvents<Item, Config>({ openDetails: select });

  return (
    <g>
      {rows.map((row, index) => (
        <g key={row[0]?.key ?? "empty"} transform={`translate(0 ${index * rowHeight})`}>
          {row.map(({ item, key, start, end, visible, label }) => {
            const bounds = labeledBounds({ start, end, label });
            const fill = featureColor?.(item, color) ?? color;
            return (
              <g key={key} {...(visible && events(item, accessibleName(item)))}>
                {visible && (
                  <rect
                    x={bounds.start}
                    width={Math.max(minHitWidth, bounds.end - bounds.start)}
                    height={rowHeight}
                    fill="transparent"
                  />
                )}
                {renderGlyph?.({ item, x, start, end, height: rowHeight, color: fill }) ?? (
                  <rect
                    x={start}
                    y={rowHeight * 0.16}
                    width={end - start}
                    height={rowHeight * 0.68}
                    fill={fill}
                    pointerEvents="none"
                  />
                )}
                {label && (
                  <text
                    x={label.x}
                    y={rowHeight / 2}
                    textAnchor={label.anchor}
                    dominantBaseline="central"
                    fontSize={fontSize}
                    textLength={label.width}
                    lengthAdjust="spacingAndGlyphs"
                    fill={label.interior ? "white" : fill}
                    stroke={label.interior ? "#111111" : undefined}
                    strokeWidth={label.interior ? 2.5 : undefined}
                    paintOrder={label.interior ? "stroke" : undefined}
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
      {visibleRowCount === 0 && (
        <TrackLabel anchor="center" y={rowHeight / 2} overflow="truncate">
          {emptyMessage}
        </TrackLabel>
      )}
      {hiddenCount > 0 && (
        <TrackLabel anchor="center" y={featuresHeight + statusHeight / 2} overflow="truncate">
          {`${hiddenCount.toLocaleString("en-US")} ${itemPlural} omitted (row limit)`}
        </TrackLabel>
      )}
      {selected && renderDetails(selected, close)}
    </g>
  );
}
