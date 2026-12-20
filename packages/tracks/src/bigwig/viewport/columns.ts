import type { BigWigRecord } from "@weng-lab/genomic-reader";
import type { SignalWindow, WindowRequest } from "./protocol";

export type Tile = {
  starts: Uint32Array;
  ends: Uint32Array;
  low: Float32Array;
  high: Float32Array;
};

/** Reader values and extrema are float32 on disk. Keep original, unclipped coordinates. */
export function pack(rows: readonly BigWigRecord[]): Tile {
  const starts = new Uint32Array(rows.length);
  const ends = new Uint32Array(rows.length);
  const low = new Float32Array(rows.length);
  const high = new Float32Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    starts[i] = row.start;
    ends[i] = row.end;
    low[i] = row.kind === "value" ? row.value : row.min;
    high[i] = row.kind === "value" ? row.value : row.max;
  }
  return { starts, ends, low, high };
}

export function columns(region: SignalWindow["region"], width: number): SignalWindow {
  const count = Math.max(1, Math.floor(width));
  return {
    region,
    low: new Float32Array(count).fill(NaN),
    high: new Float32Array(count).fill(NaN),
    min: Infinity,
    max: -Infinity,
    gaps: false,
  };
}

export function addToWindow(
  out: SignalWindow,
  start: number,
  end: number,
  min: number,
  max: number,
) {
  const { region, low, high } = out;
  const span = region.end - region.start;
  const x0 = Math.max(0, Math.floor(((start - region.start) * low.length) / span));
  const x1 = Math.min(low.length, Math.ceil(((end - region.start) * low.length) / span));
  for (let x = x0; x < x1; x++) {
    if (Number.isNaN(low[x]) || min < low[x]) low[x] = min;
    if (Number.isNaN(high[x]) || max > high[x]) high[x] = max;
  }
}

/**
 * Compute visible extrema from original intervals, not a slice of overscan
 * pixels. A peak just outside the viewport must not change the y-axis.
 */
export function project(request: WindowRequest) {
  const { region, visibleRegion: view, width } = request;
  const output = columns(region, width);
  const coverage = new Uint8Array(
    Math.max(1, Math.floor(width * ((view.end - view.start) / (region.end - region.start)))),
  );
  const span = view.end - view.start;
  return {
    append(tile: Tile, floor: number) {
      for (let i = 0; i < tile.starts.length; i++) {
        const start = tile.starts[i],
          end = tile.ends[i];
        // A record can overlap any number of independently cached tiles.
        // The first requested tile owns left overhangs. Each later tile
        // contributes only starts in its own interval, preserving equal starts.
        if (start < floor || start >= region.end || end <= region.start) continue;
        const min = tile.low[i],
          max = tile.high[i];
        addToWindow(output, start, end, min, max);
        if (start >= view.end || end <= view.start) continue;
        output.min = Math.min(output.min, min);
        output.max = Math.max(output.max, max);
        coverage.fill(
          1,
          Math.max(0, Math.floor(((start - view.start) * coverage.length) / span)),
          Math.ceil(((end - view.start) * coverage.length) / span),
        );
      }
    },
    finish() {
      output.gaps = coverage.includes(0);
      return output;
    },
  };
}
