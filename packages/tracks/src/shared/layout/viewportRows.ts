import type { HorizontalBounds } from ".";
import { partitionByViewport } from "../viewport";

type MeasuredItem<T> = {
  item: T;
  bounds: HorizontalBounds;
  index: number;
};

export function packViewportRows<T>(
  items: readonly T[],
  getBounds: (item: T) => HorizontalBounds,
  intersectsViewport: (item: T) => boolean,
  options: { gap?: number } = {},
): { rows: T[][]; visibleRowCount: number } {
  const gap = options.gap ?? 10;
  const visible: MeasuredItem<T>[] = [];
  const outside: MeasuredItem<T>[] = [];
  items.forEach((item, index) => {
    const measured = { item, bounds: getBounds(item), index };
    (intersectsViewport(item) ? visible : outside).push(measured);
  });

  // Visible items arrive left to right, so only the last item in a row can collide.
  const rows: MeasuredItem<T>[][] = [];
  for (const measured of visible.sort(compareMeasured)) {
    const row = rows.find((placed) => {
      const last = placed.at(-1);
      return !last || last.bounds.end + gap <= measured.bounds.start;
    });
    if (row) {
      row.push(measured);
    } else {
      rows.push([measured]);
    }
  }
  const visibleRowCount = rows.length;
  // Overscan may fit on either side of a visible item. It never increases the track height.
  for (const measured of outside.sort(compareMeasured)) {
    const row = rows.find((candidate) =>
      candidate.every((placed) => separated(placed.bounds, measured.bounds, gap)),
    );
    if (row) {
      row.push(measured);
    } else {
      rows.push([measured]);
    }
  }

  return {
    rows: rows.map((row) => {
      if (outside.length) {
        row.sort(compareMeasured);
      }
      return row.map(({ item }) => item);
    }),
    visibleRowCount,
  };
}

function separated(left: HorizontalBounds, right: HorizontalBounds, gap: number) {
  return left.end + gap <= right.start || right.end + gap <= left.start;
}

function compareMeasured<T>(left: MeasuredItem<T>, right: MeasuredItem<T>) {
  return left.bounds.start - right.bounds.start || left.index - right.index;
}

/** One item per row, in source order within the viewport and then within overscan. */
export function fullViewportRows<T>(
  items: readonly T[],
  intersectsViewport: (item: T) => boolean,
  maxRows = Infinity,
) {
  const { visible, outside } = partitionByViewport(items, intersectsViewport);
  const shown = visible.slice(0, maxRows);
  const overscan = outside.slice(0, maxRows - shown.length);
  return {
    rows: [...shown, ...overscan].map((item) => [item]),
    visibleRowCount: shown.length,
    hiddenCount: visible.length - shown.length,
  };
}

/** Render in source order while moving items to the rows assigned by layout. */
export function indexRows<T>(rows: readonly (readonly T[])[]) {
  const indexes = new Map<T, number>();
  rows.forEach((row, index) => {
    for (const item of row) {
      indexes.set(item, index);
    }
  });
  return indexes;
}
