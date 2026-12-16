import type { SignalPoint } from ".";

export type YRange = { min: number; max: number };

/** The data extent before a renderer applies its policy for constant signals. */
export function signalExtent(channels: readonly (readonly SignalPoint[])[]): YRange {
  let min = Infinity;
  let max = -Infinity;
  for (const channel of channels) {
    for (const point of channel) {
      if (point.min !== null) {
        min = Math.min(min, point.min);
      }
      if (point.max !== null) {
        max = Math.max(max, point.max);
      }
    }
  }
  return min === Infinity || max === -Infinity ? { min: 0, max: 1 } : { min, max };
}

function clamp(value: number, range: YRange) {
  return Math.max(range.min, Math.min(range.max, value));
}

export function signalIntensity(value: number, range: YRange) {
  return (clamp(value, range) - range.min) / (range.max - range.min || 1);
}

/** Shared vertical coordinates for a signal plot and its per-base glyphs. */
export function createSignalScale(range: YRange, height: number) {
  const span = range.max - range.min;
  const y = (value: number) =>
    span === 0 ? height : height - ((clamp(value, range) - range.min) * height) / span;
  const baseline = y(0);
  const ticks = [
    { value: range.max, y: 0 },
    { value: range.min, y: height },
    ...(range.min < 0 && range.max > 0 ? [{ value: 0, y: baseline }] : []),
  ];
  return { range, height, y, baseline, ticks };
}
