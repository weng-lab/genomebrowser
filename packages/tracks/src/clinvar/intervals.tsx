import { TrackLabel } from "@weng-lab/genomebrowser";
import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { Bed12Glyph } from "../bigbed/bed12Glyph";
import type { FeatureEvents } from "../shared/featureEvents";
import type { ClinVarItem } from "./fetch";
import { variantLabel } from "./intervalLayout";
import type { layoutClinVarIntervals } from "./intervalLayout";
import type { ClinVarConfig } from "./schema";

export function ClinVarIntervals({
  layout,
  region,
  dataset,
  events,
  empty,
}: {
  layout: ReturnType<typeof layoutClinVarIntervals>;
  region: GenomicRegion;
  dataset: ClinVarConfig["dataset"];
  events: (item: ClinVarItem, label: string, focusable: boolean) => FeatureEvents;
  empty: boolean;
}) {
  const { rows, rowHeight, fontSize, x } = layout;
  return (
    <g>
      {empty && (
        <TrackLabel anchor="center" overflow="truncate">
          No ClinVar annotations in view
        </TrackLabel>
      )}
      {rows.map((row, index) => (
        <g key={index} transform={`translate(0 ${index * rowHeight})`}>
          {row.map(({ item, color, start, end, label, visible }, column) => (
            <g key={`${item.start}:${item.end}:${column}`}>
              {item.kind === "variant" && item.start < item.end ? (
                <Bed12Glyph item={item} x={x} rowHeight={rowHeight} color={color} region={region} />
              ) : (
                <rect
                  x={start}
                  y={rowHeight * 0.05}
                  width={end - start}
                  height={rowHeight * 0.9}
                  fill={color}
                />
              )}
              <rect
                x={start}
                y={0}
                width={end - start}
                height={rowHeight}
                fill="transparent"
                {...events(item, variantLabel(item, dataset), visible)}
              />
              {label && (
                <text
                  x={label.x}
                  y={rowHeight / 2}
                  textAnchor={label.anchor}
                  dominantBaseline="central"
                  textLength={label.width}
                  lengthAdjust="spacingAndGlyphs"
                  fill={label.fill ?? color}
                  fontSize={fontSize}
                  pointerEvents="none"
                >
                  {label.text}
                </text>
              )}
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}
