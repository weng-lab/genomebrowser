import { packViewportRows } from "./viewportRows";

export type HorizontalBounds = { start: number; end: number };

export {
  defaultRowHeight,
  isRowLayoutConfig,
  maxDetailedRowsSchema,
  maxRowsSchema,
  minimumRowHeight,
  rowCountFromTrackHeight,
  rowHeightFromTrackHeight,
  rowHeightSchema,
  trackHeightFromRowCount,
  useRowLayout,
  useTrackHeight,
} from "./rowLayout";
export type { RowLayoutConfig } from "./rowLayout";
export { fullViewportRows, indexRows, packViewportRows } from "./viewportRows";
export {
  intervalLabelGap,
  intervalLabelWidth,
  labeledBounds,
  placeIntervalLabel,
  type IntervalLabel,
} from "./intervalLabel";

export function packRows<T>(
  items: readonly T[],
  getBounds: (item: T) => HorizontalBounds,
  options: { gap?: number } = {},
): T[][] {
  return packViewportRows(items, getBounds, () => true, options).rows;
}
