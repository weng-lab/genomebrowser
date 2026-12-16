import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { denseBedRows, renderBedRow } from "../bigbed/rows";
import { useFeatureEvents } from "../shared/featureEvents";
import { createGenomicXScale } from "../shared/coordinates";
import { useRowLayout } from "../shared/layout";
import { intersectsVisibleRegion, partitionByViewport } from "../shared/viewport";
import type { BulkBedData, BulkBedRect } from "./types";
import type { BulkBedConfig } from "./schema";

export function FullBulkBed({
  id,
  config,
  color,
  data,
  visibleRegion,
  region,
  width,
}: TrackRendererProps<BulkBedConfig, BulkBedData>) {
  const x = createGenomicXScale(region, width);
  const gap = config.gap ?? 2;
  const datasets = data.map((rows, index) => ({
    rows,
    name: config.datasets[index]?.name || `Dataset ${index + 1}`,
  }));
  const { visible, outside } = partitionByViewport(datasets, ({ rows }) =>
    rows.some((row) => intersectsVisibleRegion(row, visibleRegion)),
  );
  const renderData = [...visible, ...outside];
  const { rowHeight, trackHeight } = useRowLayout(id, visible.length, config);
  const contentHeight = Math.max(0, rowHeight - gap);
  const events = useFeatureEvents<BulkBedRect, BulkBedConfig>();
  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {renderData.map(({ rows: datasetRows, name: datasetName }, datasetIndex) => {
        const rows = denseBedRows(datasetRows).map((row) => ({
          ...row,
          datasetName: typeof row.datasetName === "string" ? row.datasetName : datasetName,
        }));
        return (
          <g key={datasetName} transform={`translate(0,${datasetIndex * rowHeight})`}>
            {renderBedRow(rows, x, events, {
              color,
              visibleRegion,
              labelPrefix: (row) => `${row.datasetName} `,
              y: 0,
              height: contentHeight,
            })}
          </g>
        );
      })}
    </g>
  );
}
