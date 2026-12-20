import { lighten, signalIntensity, createSignalScale } from "../../shared/signal";
import { resolveBigWigRange } from "../helpers";
import type { BigWigConfig } from "../schema";
import type { SignalWindow } from "./protocol";

export function signalRange(data: SignalWindow, config: BigWigConfig) {
  let { min, max } = data;
  if (min === Infinity) return resolveBigWigRange({ min: 0, max: 1 }, config.yRange);
  if (min === max || (data.gaps && config.fillWithZero)) {
    min = Math.min(0, min);
    max = Math.max(0, max);
    if (min === max) max = 1;
  }
  return resolveBigWigRange({ min, max }, config.yRange);
}

export function fullPaths(
  data: SignalWindow,
  config: BigWigConfig,
  height: number,
  preview = false,
) {
  const scale = createSignalScale(signalRange(data, config), height);
  const { baseline, range } = scale;
  // Avoid strings of subpixel noise and redundant vertical steps in temporary
  // paths. Scientific values and the final SVG use the unrounded scale.
  const y = preview ? (value: number) => Math.round(scale.y(value) * 8) / 8 : scale.y;
  const markClamps = !preview && config.showClampIndicators !== false;
  let highPath = "M0 " + baseline,
    lowPath = highPath;
  let above = "",
    below = "";
  let lastHigh = baseline,
    lastLow = baseline;
  for (let i = 0; i < data.high.length; i++) {
    const missing = Number.isNaN(data.high[i]);
    const max = missing ? 0 : data.high[i];
    const min = missing ? 0 : data.low[i];
    const high = y(max);
    if (high !== lastHigh) {
      highPath += "H" + i + "V" + high;
      lastHigh = high;
    }
    if (range.min < 0) {
      const low = y(min);
      if (low !== lastLow) {
        lowPath += "H" + i + "V" + low;
        lastLow = low;
      }
    }
    if (markClamps && (!missing || config.fillWithZero)) {
      if (max > range.max) above += "M" + (i + 0.5) + " 0v2";
      if (min < range.min) below += "M" + (i + 0.5) + " " + height + "v-2";
    }
  }
  const close = "H" + data.high.length + "V" + baseline + "Z";
  return {
    scale,
    high: highPath + close,
    low: range.min < 0 ? lowPath + close : null,
    above,
    below,
  };
}

/** Run-length encode adjacent pixels before grouping rectangles by 8-bit fill. */
export function densePaths(
  data: SignalWindow,
  config: BigWigConfig,
  height: number,
  color: string,
) {
  const range = signalRange(data, config);
  const paths = new Map<string, string>();
  const palette: string[] = [];
  const top = height / 3;
  let start = 0,
    last = "";
  for (let i = 0; i <= data.high.length; i++) {
    const value = data.high[i];
    const intensity = Number.isNaN(value)
      ? config.fillWithZero
        ? signalIntensity(0, range)
        : 0
      : signalIntensity(value, range);
    const shade = Math.round((0.65 - intensity * 0.65) * 255);
    const fill = i === data.high.length ? "" : (palette[shade] ??= lighten(color, shade / 255));
    if (last === fill) continue;
    if (i > start) {
      const width = i - start;
      paths.set(
        last,
        (paths.get(last) ?? "") +
          "M" +
          start +
          " " +
          top +
          "h" +
          width +
          "v" +
          top +
          "h-" +
          width +
          "Z",
      );
    }
    start = i;
    last = fill;
  }
  return paths;
}
