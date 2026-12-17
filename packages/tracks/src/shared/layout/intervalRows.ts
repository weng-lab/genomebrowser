import { intervalLabelGap, labeledBounds } from "./intervalLabel";
import { fullViewportRows, packViewportRows } from "./viewportRows";

export type IntervalDisplay = "dense" | "squish" | "pack" | "full";

export function layoutIntervalRows<
  T extends Parameters<typeof labeledBounds>[0] & { visible: boolean },
>(glyphs: readonly T[], display: IntervalDisplay, maxRows: number) {
  const visible = (glyph: T) => glyph.visible;
  if (display === "dense") {
    return { rows: [glyphs], visibleRowCount: Number(glyphs.some(visible)), hiddenCount: 0 };
  }
  if (display === "full") return fullViewportRows(glyphs, visible, maxRows);

  const packed = packViewportRows(glyphs, labeledBounds, visible, { gap: intervalLabelGap });
  return {
    rows: packed.rows.slice(0, maxRows),
    visibleRowCount: Math.min(packed.visibleRowCount, maxRows),
    hiddenCount: packed.rows
      .slice(maxRows)
      .reduce((count, row) => count + row.filter(visible).length, 0),
  };
}
