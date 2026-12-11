import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { packViewportRows } from "../shared/layout/viewportRows";
import { intersectsVisibleRegion } from "../shared/viewport";
import type { ClinGenItem } from "./fetch";
import type { ClinGenDisplay } from "./schema";

const labelGap = 4;

type Label = { x: number; anchor: "start" | "end"; width: number };
type Feature = {
  item: ClinGenItem;
  start: number;
  end: number;
  visible: boolean;
  label?: Label;
};

export function layoutClinGen(
  data: ClinGenItem[],
  display: ClinGenDisplay,
  region: GenomicRegion,
  visibleRegion: GenomicRegion,
  width: number,
  fontSize: number,
  maxRows: number,
): { rows: Feature[][]; visibleRowCount: number; hiddenCount: number } {
  const x = createGenomicXScale(region, width);
  const viewport = { start: x(visibleRegion.start), end: x(visibleRegion.end) };
  const features: Feature[] = data
    .filter((item) => intersectsVisibleRegion(item, region))
    .map((item) => {
      const start = Math.max(0, x(item.start));
      const end = Math.min(width, x(item.end));
      const visible = intersectsVisibleRegion(item, visibleRegion);
      const label =
        visible && display !== "dense" && fontSize >= 7 && item.name
          ? placeLabel(item.name, fontSize, start, end, viewport)
          : undefined;
      return { item, start, end, visible, label };
    });

  if (display === "dense") {
    return { rows: [features], visibleRowCount: 1, hiddenCount: 0 };
  }
  if (display === "full") {
    const visible = features.filter((feature) => feature.visible);
    const shown = visible.slice(0, maxRows);
    const overscan = features
      .filter((feature) => !feature.visible)
      .slice(0, maxRows - shown.length);
    return {
      rows: [...shown, ...overscan].map((feature) => [feature]),
      visibleRowCount: shown.length,
      hiddenCount: visible.length - shown.length,
    };
  }

  const packed = packViewportRows(
    features,
    ({ start, end, label }) => ({
      start: label?.anchor === "end" ? label.x - label.width : start,
      end: label?.anchor === "start" ? label.x + label.width : end,
    }),
    (feature) => feature.visible,
    { gap: labelGap },
  );
  return { ...packed, hiddenCount: 0 };
}

function placeLabel(
  text: string,
  fontSize: number,
  start: number,
  end: number,
  viewport: { start: number; end: number },
): Label | undefined {
  const width = text.length * fontSize * 0.65;
  if (end + labelGap + width <= viewport.end) {
    return { x: end + labelGap, anchor: "start", width };
  }
  if (start - labelGap - width >= viewport.start) {
    return { x: start - labelGap, anchor: "end", width };
  }
}
