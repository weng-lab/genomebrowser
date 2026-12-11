import { Fragment, useState } from "react";
import { TrackLabel, useInteraction, useTooltip } from "@weng-lab/genomebrowser";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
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
  const interaction = useInteraction<ClinGenItem>();
  const tooltip = useTooltip<ClinGenItem, ClinGenConfig>();
  const [selected, setSelected] = useState<ClinGenItem>();

  function select(item: ClinGenItem) {
    tooltip.hide();
    if (interaction?.onClick) {
      interaction.onClick(item);
    } else {
      setSelected(item);
    }
  }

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
      return (
        <Fragment key={`${identity}:${occurrence}`}>
          <rect
            x={start}
            y={rowHeight * 0.2}
            width={Math.max(1, end - start)}
            height={rowHeight * 0.6}
            fill={item.color ?? color}
            style={{ cursor: "pointer" }}
            role={visible ? "button" : undefined}
            aria-label={visible ? item.name : undefined}
            tabIndex={visible ? 0 : undefined}
            onClick={() => select(item)}
            onKeyDown={
              visible
                ? (event) => {
                    if (event.key !== "Enter" && event.key !== " ") {
                      return;
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    select(item);
                  }
                : undefined
            }
            onMouseEnter={(event) => {
              interaction?.onHover?.(item);
              tooltip.show(item, event);
            }}
            onMouseLeave={() => {
              interaction?.onLeave?.(item);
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
      {selected && <ClinGenDetails item={selected} onClose={() => setSelected(undefined)} />}
    </g>
  );
}
