import { TrackLabel, type TrackRendererProps } from "@weng-lab/genomebrowser";
import type { BigBedIntervalSummary } from "./cachedFiles";
import { createGenomicXScale } from "./coordinates";
import { bigBedCoverage, type CoverageRun } from "./coverage";
import { useTrackHeight } from "./layout";

const statusHeight = 16;

type CoverageData = BigBedIntervalSummary | { kind: "coverage"; bars: CoverageRun[] };

export function BigBedIntervalCoverage({
  id,
  color,
  region,
  width,
  data,
  graphHeight,
  messages,
}: Pick<TrackRendererProps<unknown, CoverageData>, "id" | "color" | "region" | "width" | "data"> & {
  graphHeight: number;
  messages: { density: string; empty: string; zoom: string };
}) {
  // The plot scale and height belong to the fetched region, including its panning buffer.
  const bars =
    data.kind === "summary" ? bigBedCoverage(data.bins) : data.kind === "coverage" ? data.bars : [];
  const height = statusHeight + (bars.length ? graphHeight : 0);
  const peak = bars.reduce((max, bar) => Math.max(max, bar.depth), 0) || 1;
  const x = createGenomicXScale(region, width);
  useTrackHeight(id, height);

  const message =
    data.kind === "zoom-in" ? messages.zoom : bars.length ? messages.density : messages.empty;
  return (
    <g>
      {bars.map(({ start, end, depth }) => {
        const h = (depth / peak) * graphHeight;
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
