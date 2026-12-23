import type { SignalPoint, createSignalScale } from "../shared/signal";

type ClampPaths = { high: string; low: string };

export function clampPaths(
  points: readonly SignalPoint[],
  { range, height }: ReturnType<typeof createSignalScale>,
  step = 1,
): ClampPaths {
  let high = "";
  let low = "";
  for (const { x, min, max } of points) {
    const center = (x + 0.5) * step;
    if (max !== null && max > range.max) high += `M ${center} 0 l 0 2 `;
    if (min !== null && min < range.min) low += `M ${center} ${height} l 0 -2 `;
  }
  return { high, low };
}

export function renderClampTicks(paths: ClampPaths, color: string) {
  return (
    <>
      <path d={paths.high} stroke={color} strokeWidth={1} fill="none" />
      <path d={paths.low} stroke={color} strokeWidth={1} fill="none" />
    </>
  );
}
