import { useTheme } from "@mui/material/styles";
import { useMemo } from "react";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { BigBedIntervalCoverage } from "../shared/bigBedIntervalCoverage";
import { binCoverageRuns, coverageRuns } from "../shared/coverage";
import { IntervalTrackRows } from "../shared/intervalTrackRows";
import { intervalLabelGap, type IntervalLabel } from "../shared/layout/intervalLabel";
import type { IntervalDisplay } from "../shared/layout/intervalRows";
import { HgncDialog } from "./details";
import { hgncLabels, hgncTitle } from "./presentation";
import { hgncLocusTypeFilter, type HgncConfig, type HgncFeature } from "./schema";
import type { HgncData } from "./source";

type Props = TrackRendererProps<HgncConfig, HgncData>;
const messages = {
  density: "HGNC annotation density · zoom in for details",
  empty: "No HGNC annotations in view",
  zoom: "Zoom in to see HGNC annotations",
};
const filteredMessages = {
  ...messages,
  empty: "No HGNC annotations match the selected locus types",
  zoom: "Zoom in to see HGNC annotations for the selected locus types",
};

export const DenseHgnc = (props: Props) => <HgncTrack {...props} display="dense" />;
export const SquishedHgnc = (props: Props) => <HgncTrack {...props} display="squish" />;
export const PackedHgnc = (props: Props) => <HgncTrack {...props} display="pack" />;
export const FullHgnc = (props: Props) => <HgncTrack {...props} display="full" />;

function HgncTrack({ data, ...props }: Props & { display: IntervalDisplay }) {
  const { config, display, region, width } = props;
  const { chromosome, start, end } = region;
  const { locusTypes, densityGraph } = config;
  const { palette } = useTheme();
  const selected = useMemo(() => {
    const filter = hgncLocusTypeFilter(locusTypes);
    return filter === undefined ? undefined : new Set<string>(filter);
  }, [locusTypes]);
  const items = useMemo(() => {
    if (data.kind !== "items") return [];
    return selected ? data.items.filter((item) => selected.has(item.locus_type)) : data.items;
  }, [data, selected]);

  const needsIndividualRecords = data.kind !== "items" && selected?.size !== 0;
  const density = useMemo(() => {
    if (!densityGraph || needsIndividualRecords) return undefined;
    const window = { chromosome, start, end };
    const bins = binCoverageRuns(coverageRuns(items, window), window, Math.min(1024, width));
    const bars = bins.flatMap(({ start, end, mean }) =>
      mean > 0 ? [{ start, end, depth: mean }] : [],
    );
    return { kind: "coverage", bars } as const;
  }, [densityGraph, needsIndividualRecords, items, chromosome, start, end, width]);

  const text = selected ? filteredMessages : messages;
  const coverageText = densityGraph ? { ...text, density: "HGNC annotation density" } : text;

  if (data.kind !== "items" && needsIndividualRecords) {
    return (
      <BigBedIntervalCoverage
        {...props}
        graphHeight={24}
        data={selected ? { kind: "zoom-in" } : data}
        messages={coverageText}
      />
    );
  }
  if (density) {
    return (
      <BigBedIntervalCoverage {...props} graphHeight={24} data={density} messages={coverageText} />
    );
  }

  const labels = new Set(config.labels);
  return (
    <IntervalTrackRows
      {...props}
      items={items}
      featureLabel={(item) => hgncLabels(item, labels)}
      accessibleName={hgncTitle}
      featureColor={(item, color) => (config.colorMode === "source" ? item.reserved : color)}
      renderGlyph={
        display === "dense"
          ? undefined
          : (glyph) => strandGlyph(glyph, width, palette.getContrastText(glyph.color))
      }
      interiorLabelColor={palette.getContrastText}
      renderDetails={(item, close) => <HgncDialog item={item} onClose={close} />}
      emptyMessage={text.empty}
      itemPlural="annotations"
    />
  );
}

function strandGlyph(
  {
    item,
    start,
    end,
    height,
    color,
    label,
  }: {
    item: HgncFeature;
    start: number;
    end: number;
    height: number;
    color: string;
    label?: IntervalLabel;
  },
  plotWidth: number,
  arrowColor: string,
) {
  const left = Math.max(0, start);
  const right = Math.min(plotWidth, end);
  const count = Math.floor((right - left) / 8);
  if (count <= 0 || height < 7 || (item.strand !== "+" && item.strand !== "-")) return undefined;

  const direction = item.strand === "+" ? 1 : -1;
  const middle = height / 2;
  const size = Math.min(2.5, height / 5);
  const path = Array.from({ length: count }, (_, index) => {
    const center = left + ((index + 1) * (right - left)) / (count + 1);
    if (
      label?.interior &&
      center + size > label.x - intervalLabelGap &&
      center - size < label.x + label.width + intervalLabelGap
    )
      return "";
    const tail = center - direction * size;
    return `M ${tail} ${middle - size} L ${center + direction * size} ${middle} L ${tail} ${middle + size}`;
  })
    .filter(Boolean)
    .join(" ");

  return (
    <g pointerEvents="none">
      <rect x={start} y={height * 0.16} width={end - start} height={height * 0.68} fill={color} />
      {path && <path d={path} fill="none" stroke={arrowColor} strokeWidth={1} />}
    </g>
  );
}
