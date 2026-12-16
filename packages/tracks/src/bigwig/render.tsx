import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { getRenderedPoints, getViewportRange } from "./helpers";
import { ValueLabels } from "../shared/ValueLabels";
import {
  createSignalScale,
  getPointAtMouseX,
  hasSignalData,
  lighten,
  SignalHoverOverlay,
  signalIntensity,
} from "../shared/signal";
import type { SignalPoint } from "../shared/signal";
import type { BigWigData } from "./types";
import type { BigWigConfig } from "./schema";

export function FullBigWig({
  config,
  color,
  data,
  width,
  height,
  visibleRegion,
  region,
}: TrackRendererProps<BigWigConfig, BigWigData>) {
  const points = getRenderedPoints(config, data, region, width);
  const range = getViewportRange(config, data, visibleRegion, region, width);
  const scale = createSignalScale(range, height);
  const paths = createSignalPaths(points, scale);
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      <line
        x1={0}
        x2={width}
        y1={scale.baseline}
        y2={scale.baseline}
        stroke="#dddddd"
        strokeWidth={1}
      />
      {range.min < 0 && <path d={paths.minPath} fill={lighten(color, 0.2)} />}
      <path d={paths.maxPath} fill={color} />
      {(config.showClampIndicators ?? true) && (
        <>
          <path
            d={paths.clampHighPath}
            stroke={config.clampIndicatorColor}
            strokeWidth={1}
            fill="none"
          />
          <path
            d={paths.clampLowPath}
            stroke={config.clampIndicatorColor}
            strokeWidth={1}
            fill="none"
          />
        </>
      )}
      <ValueLabels height={height} ticks={scale.ticks} />
      <SignalHoverOverlay<SignalPoint, BigWigConfig>
        width={width}
        height={height}
        pointAt={(x) => signalHover(points, x, width)}
      />
    </g>
  );
}

export function DenseBigWig({
  config,
  color,
  data,
  width,
  height,
  visibleRegion,
  region,
}: TrackRendererProps<BigWigConfig, BigWigData>) {
  const points = getRenderedPoints(config, data, region, width);
  const range = getViewportRange(config, data, visibleRegion, region, width);
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      {points.map((point) => {
        const value = point.max ?? point.min;
        const intensity = value === null ? 0 : signalIntensity(value, range);
        return (
          <rect
            key={point.x}
            x={point.x}
            y={height / 3}
            width={1}
            height={height / 3}
            fill={lighten(color, 0.65 - intensity * 0.65)}
          />
        );
      })}
      <SignalHoverOverlay<SignalPoint, BigWigConfig>
        width={width}
        height={height}
        pointAt={(x) => signalHover(points, x, width)}
      />
    </g>
  );
}

function signalHover(points: SignalPoint[], x: number, width: number) {
  const point = getPointAtMouseX(points, x, width);
  if (!point) {
    return undefined;
  }
  return { x: point.x, tooltip: point, interaction: hasSignalData(point) ? point : undefined };
}

function createSignalPaths(points: SignalPoint[], scale: ReturnType<typeof createSignalScale>) {
  const { y, baseline: zeroY, height, range } = scale;
  let minPath = `M 0 ${zeroY}`;
  let maxPath = `M 0 ${zeroY}`;
  let clampHighPath = "";
  let clampLowPath = "";
  for (const point of points) {
    if (point.min === null || point.max === null) {
      continue;
    }
    const minY = y(point.min);
    const maxY = y(point.max);
    const x2 = point.x + 1;
    const centerX = point.x + 0.5;
    minPath += ` L ${point.x} ${zeroY} L ${point.x} ${minY} L ${x2} ${minY} L ${x2} ${zeroY}`;
    maxPath += ` L ${point.x} ${zeroY} L ${point.x} ${maxY} L ${x2} ${maxY} L ${x2} ${zeroY}`;
    if (point.max > range.max) {
      clampHighPath += `M ${centerX} 0 l 0 2 `;
    }
    if (point.min < range.min) {
      clampLowPath += `M ${centerX} ${height} l 0 -2 `;
    }
  }
  return { minPath, maxPath, clampHighPath, clampLowPath };
}
