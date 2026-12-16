import { RepeatCoverage } from "../coverage";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useFeatureEvents } from "../../shared/featureEvents";
import type { FeatureEventProps } from "../../shared/featureEvents";
import { createGenomicXScale } from "../../shared/coordinates";
import {
  intervalLabelWidth,
  packViewportRows,
  trackHeightFromRowCount,
  useRowLayout,
} from "../../shared/layout";
import { intersectsVisibleRegion } from "../../shared/viewport";
import { repeatShade } from "./presentation";
import { RepeatClassLabel, REPEAT_CLASS_LABEL_WIDTH } from "./classLabel";
import type { RepeatMaskerConfig } from "../schema";
import { repeatCategories } from "./types";
import type {
  StandardRepeatMaskerData,
  StandardRepeatMaskerItem,
  StandardRepeatMaskerRepeat,
} from "./types";

type Props = TrackRendererProps<RepeatMaskerConfig, StandardRepeatMaskerData>;
type Mode = "full" | "pack" | "dense";
type LayoutItem = {
  key: string;
  repeat: StandardRepeatMaskerRepeat;
  start: number;
  end: number;
  label: string;
  labelWidth: number;
};
type LayoutInput = Pick<Props, "config" | "data" | "region" | "visibleRegion" | "width">;

export function FullStandardRepeatMasker(props: Props) {
  return <RepeatRows {...props} mode="full" />;
}
export function PackedStandardRepeatMasker(props: Props) {
  return <RepeatRows {...props} mode="pack" />;
}
export function DenseStandardRepeatMasker(props: Props) {
  return <RepeatRows {...props} mode="dense" />;
}

function layoutRepeats({ config, data, region, visibleRegion, width }: LayoutInput, mode: Mode) {
  const fontSize = Math.min(10, config.rowHeight * 0.4);
  if (data.kind !== "repeats" || mode === "dense") {
    return { layouts: [], rowCount: 1, summary: true, fontSize };
  }
  const x = createGenomicXScale(region, width);
  const viewportLeft = Math.max(0, x(visibleRegion.start));
  const occurrences = new Map<string, number>();
  const items: LayoutItem[] = data.repeats
    .map((repeat) => {
      const start = Math.max(0, x(repeat.start));
      const end = Math.min(width, x(repeat.end));
      const labelWidth = intervalLabelWidth(repeat.name, fontSize, 0.6);
      const label =
        config.showLabels &&
        (mode !== "full" || start > viewportLeft + REPEAT_CLASS_LABEL_WIDTH) &&
        end - start > labelWidth + 4
          ? repeat.name
          : "";
      const identity = `${repeat.chromosome}:${repeat.repeatId}:${repeat.start}:${repeat.end}`;
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return {
        key: `${identity}:${occurrence}`,
        repeat,
        start,
        end,
        label,
        labelWidth,
      };
    })
    .filter((item) => item.end > item.start);
  const visible = (item: LayoutItem) => intersectsVisibleRegion(item.repeat, visibleRegion);
  const pack = (values: LayoutItem[]) =>
    packViewportRows(values, (item) => item, visible, { gap: 4 }).rows;
  const bands =
    mode === "full"
      ? repeatCategories.map((category) => ({
          category,
          rows: pack(items.filter((item) => item.repeat.category === category)),
        }))
      : [{ category: "", rows: pack(items) }];
  let rowCount = 0;
  const layouts = bands.map((band) => {
    const first = rowCount;
    rowCount += Math.max(1, band.rows.length);
    return { ...band, first };
  });
  return { layouts, rowCount, summary: false, fontSize };
}

function RepeatRows(props: Props & { mode: Mode }) {
  const { id, config, width, mode } = props;
  const { layouts, rowCount, summary, fontSize } = layoutRepeats(props, mode);
  const { rowHeight, trackHeight } = useRowLayout(id, rowCount, config);
  const events = useFeatureEvents<StandardRepeatMaskerItem, RepeatMaskerConfig>({
    cursor: "inherit",
  });
  return (
    <g data-repeatmasker-mode={mode}>
      {mode === "full" && (
        <style>{`
          [data-repeatmasker-class-label][data-repeatmasker-class-hover="true"]:hover > [data-repeatmasker-band-highlight] {
            fill-opacity: 0.12;
          }
        `}</style>
      )}
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {summary ? (
        <RepeatCoverage {...props} events={events} />
      ) : (
        layouts.map((band) => (
          <g key={band.category} data-repeatmasker-category={band.category}>
            {band.category && (
              <RepeatClassLabel
                category={band.category}
                top={band.first * rowHeight}
                height={trackHeightFromRowCount(band.rows.length, rowHeight)}
                highlightOnHover={config.highlightClassOnHover}
              />
            )}
            {band.rows.flatMap((row, rowIndex) =>
              row.map((item) => (
                <RepeatGlyph
                  key={item.key}
                  item={item}
                  y={(band.first + rowIndex) * rowHeight}
                  rowHeight={rowHeight}
                  fontSize={fontSize}
                  mode={mode}
                  events={events(item.repeat)}
                />
              )),
            )}
          </g>
        ))
      )}
    </g>
  );
}

function strandArrows(item: LayoutItem, top: number, height: number, mode: Mode) {
  if (mode === "dense" || height < 4 || item.repeat.strand === ".") {
    return "";
  }
  const count = Math.floor((item.end - item.start) / 12);
  const direction = item.repeat.strand === "-" ? -1 : 1;
  return Array.from({ length: count }, (_, index) => {
    const center = item.start + ((index + 1) * (item.end - item.start)) / (count + 1);
    const middle = top + height / 2;
    const size = Math.min(2, height / 2 - 1);
    return `M ${center - direction * size} ${middle - size} L ${center + direction * size} ${middle} L ${center - direction * size} ${middle + size}`;
  }).join(" ");
}

function RepeatGlyph({
  item,
  y,
  rowHeight,
  fontSize,
  mode,
  events,
}: {
  item: LayoutItem;
  y: number;
  rowHeight: number;
  fontSize: number;
  mode: Mode;
  events: FeatureEventProps;
}) {
  const top = y + rowHeight * 0.52;
  const height = rowHeight * 0.4;
  const arrows = strandArrows(item, top, height, mode);
  const lightArrows = item.repeat.milliDiv + item.repeat.milliDel + item.repeat.milliIns < 280;
  return (
    <g
      data-repeatmasker-repeat={item.repeat.repeatId}
      aria-label={`${item.repeat.name}, ${item.repeat.repClass}/${item.repeat.repFamily}, strand ${item.repeat.strand}`}
      {...events}
    >
      <rect
        data-repeatmasker-block=""
        x={item.start}
        y={top}
        width={Math.max(1, item.end - item.start)}
        height={height}
        fill={repeatShade(item.repeat)}
      />
      {arrows && (
        <path
          data-repeatmasker-strand={item.repeat.strand}
          d={arrows}
          fill="none"
          stroke={lightArrows ? "#fff" : "#111"}
          strokeWidth={1}
          pointerEvents="none"
        />
      )}
      {item.label && (
        <text
          data-repeatmasker-label=""
          textLength={item.labelWidth}
          lengthAdjust="spacingAndGlyphs"
          x={item.start + 2}
          y={y + rowHeight * 0.42}
          fontSize={fontSize}
        >
          {item.label}
        </text>
      )}
    </g>
  );
}
