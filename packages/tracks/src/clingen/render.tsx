import { Fragment } from "react";
import { TrackLabel } from "@weng-lab/genomebrowser";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useFeatureEvents } from "../shared/featureEvents";
import { useFeatureSelection } from "../shared/featureSelection";
import { trackHeightFromRowCount, useTrackHeight } from "../shared/layout";
import { ClinGenDetails } from "./details";
import type { ClinGenItem } from "./fetch";
import { layoutClinGen } from "./layout";
import type { ClinGenConfig, ClinGenDisplay } from "./schema";

type Props = TrackRendererProps<ClinGenConfig, ClinGenItem[]>;

const statusRowHeight = 14;

export function DenseClinGen(props: Props) {
  return <ClinGenTrack {...props} display="dense" />;
}

export function PackedClinGen(props: Props) {
  return <ClinGenTrack {...props} display="pack" />;
}

export function FullClinGen(props: Props) {
  return <ClinGenTrack {...props} display="full" />;
}

function ClinGenTrack({
  id,
  config,
  color,
  data,
  visibleRegion,
  region,
  width,
  display,
}: Props & { display: ClinGenDisplay }) {
  const { rowHeight, maxRows } = config;
  const fontSize = Math.min(10, rowHeight * 0.75);
  const { rows, visibleRowCount, hiddenCount } = layoutClinGen(
    data,
    display,
    region,
    visibleRegion,
    width,
    fontSize,
    maxRows,
  );
  const featureHeight = trackHeightFromRowCount(visibleRowCount, rowHeight);
  const trackHeight = featureHeight + (hiddenCount > 0 ? statusRowHeight : 0);
  useTrackHeight(id, trackHeight);
  const { selected, select, close } = useFeatureSelection<ClinGenItem>(config.url);
  const events = useFeatureEvents<ClinGenItem, ClinGenConfig>({ openDetails: select });

  const occurrences = new Map<string, number>();
  const shapes = rows.map((row) =>
    row.map(({ item, start, end, visible, label }) => {
      // Multiple annotations can have the same span and label.
      const identity = JSON.stringify([
        item.chromosome,
        item.start,
        item.end,
        item.name,
        item.color,
      ]);
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      const { style, ...featureEvents } = events(item, item.name, visible);
      return (
        <Fragment key={`${identity}:${occurrence}`}>
          <rect
            x={start}
            y={rowHeight * 0.2}
            width={Math.max(1, end - start)}
            height={rowHeight * 0.6}
            fill={item.color ?? color}
            style={style}
            {...featureEvents}
          />
          {label && (
            <text
              x={label.x}
              y={rowHeight / 2}
              textAnchor={label.anchor}
              dominantBaseline="central"
              fill="currentColor"
              fontSize={fontSize}
              textLength={label.width}
              lengthAdjust="spacingAndGlyphs"
              pointerEvents="none"
            >
              {item.name}
            </text>
          )}
        </Fragment>
      );
    }),
  );

  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {display === "dense"
        ? shapes[0]
        : shapes.map((row, index) => (
            <g key={row[0]?.key} transform={`translate(0,${index * rowHeight})`}>
              {row}
            </g>
          ))}
      {hiddenCount > 0 && (
        <TrackLabel anchor="center" y={featureHeight + statusRowHeight / 2} overflow="truncate">
          {`${hiddenCount.toLocaleString("en-US")} more ${hiddenCount === 1 ? "annotation" : "annotations"} not drawn (row limit ${maxRows.toLocaleString("en-US")})`}
        </TrackLabel>
      )}
      {selected && <ClinGenDetails item={selected} onClose={close} />}
    </g>
  );
}
