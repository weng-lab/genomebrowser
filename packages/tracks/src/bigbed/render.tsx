import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { useFeatureEvents } from "../shared/featureEvents";
import { packViewportRows, useRowLayout } from "../shared/layout";
import { intersectsVisibleRegion } from "../shared/viewport";
import { denseBedRows, renderBedRow } from "./rows";
import type { BigBedRow } from "./types";
import type { BigBedConfig } from "./schema";

export function DenseBigBed<
  Row extends BigBedRow = BigBedRow,
  Config extends BigBedConfig = BigBedConfig,
>({ id, config, color, data, visibleRegion, region, width }: TrackRendererProps<Config, Row[]>) {
  const x = createGenomicXScale(region, width);
  const { rowHeight, trackHeight } = useRowLayout(id, 1, config);
  const events = useFeatureEvents<Row, Config>();
  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {renderBedRow(denseBedRows(data), x, events, {
        color,
        visibleRegion,
        y: rowHeight * 0.2,
        height: rowHeight * 0.6,
      })}
    </g>
  );
}

export function SquishBigBed<
  Row extends BigBedRow = BigBedRow,
  Config extends BigBedConfig = BigBedConfig,
>({ id, config, color, data, visibleRegion, region, width }: TrackRendererProps<Config, Row[]>) {
  const x = createGenomicXScale(region, width);
  const packed = packViewportRows(
    data,
    (row) => ({ start: x(row.start), end: x(row.end) }),
    (row) => intersectsVisibleRegion(row, visibleRegion),
  );
  const { rowHeight, trackHeight } = useRowLayout(id, packed.visibleRowCount, config);
  const events = useFeatureEvents<Row, Config>();
  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {packed.rows.map((row, rowIndex) => (
        <g key={rowIndex} transform={`translate(0,${rowIndex * rowHeight})`}>
          {renderBedRow(row, x, events, {
            color,
            visibleRegion,
            y: rowHeight * 0.2,
            height: rowHeight * 0.6,
          })}
        </g>
      ))}
    </g>
  );
}
