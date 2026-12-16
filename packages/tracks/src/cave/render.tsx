import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { ValueLabels } from "../shared/ValueLabels";
import {
  condenseSignalRecords,
  getPointAtMouseX,
  hasSignalData,
  SignalHoverOverlay,
  signalIntensity,
} from "../shared/signal";
import type { SignalPoint } from "../shared/signal";
import type { CaveData, CaveTooltipItem } from "./types";
import type { CaveConfig } from "./schema";
const range = { min: 0, max: 1 };

export function FullCave({
  config,
  data,
  width,
  height,
  region,
}: TrackRendererProps<CaveConfig, CaveData>) {
  const topPoints = condenseSignalRecords(data.top, region, width);
  const bottomPoints = condenseSignalRecords(data.bottom, region, width);
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      <line x1={0} x2={width} y1={height / 2} y2={height / 2} stroke="#dddddd" strokeWidth={1} />
      <path d={createCavePath(topPoints, height, "top")} fill={config.topColor} />
      <path d={createCavePath(bottomPoints, height, "bottom")} fill={config.bottomColor} />
      <ValueLabels
        height={height}
        ticks={[
          { value: 0, y: 0, prefix: "Top " },
          { value: 1, y: height, prefix: "Top " },
          { value: 0.5, y: height / 2, prefix: "Top " },
        ]}
      />
      <ValueLabels
        height={height}
        align="right"
        ticks={[
          { value: 1, y: 0, prefix: "Bottom " },
          { value: 0, y: height, prefix: "Bottom " },
          { value: 0.5, y: height / 2, prefix: "Bottom " },
        ]}
      />
      <SignalHoverOverlay<CaveTooltipItem, CaveConfig>
        width={width}
        height={height}
        pointAt={(mouseX) => {
          const topPixel = getPointAtMouseX(topPoints, mouseX, width);
          const bottomPixel = getPointAtMouseX(bottomPoints, mouseX, width);
          if (!topPixel && !bottomPixel) {
            return undefined;
          }
          const x = Math.floor(mouseX);
          const top = hasSignalData(topPixel) ? topPixel : undefined;
          const bottom = hasSignalData(bottomPixel) ? bottomPixel : undefined;
          return {
            x,
            tooltip: { x, top: topPixel, bottom: bottomPixel },
            interaction: top || bottom ? { x, top, bottom } : undefined,
          };
        }}
      />
    </g>
  );
}
function createCavePath(points: SignalPoint[], height: number, side: "top" | "bottom") {
  const baseline = side === "top" ? 0 : height;
  let path = `M 0 ${baseline}`;
  for (const point of points) {
    if (point.max === null) {
      continue;
    }
    const normalized = signalIntensity(point.max, range);
    const y = side === "top" ? normalized * height : height - normalized * height;
    path += ` L ${point.x} ${baseline} L ${point.x} ${y} L ${point.x + 1} ${y} L ${point.x + 1} ${baseline}`;
  }
  return path;
}
