import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import {
  fullViewportRows,
  intervalLabelGap,
  labeledBounds,
  packViewportRows,
  placeIntervalLabel,
} from "../shared/layout";
import type { IntervalLabel } from "../shared/layout";
import { intersectsVisibleRegion } from "../shared/viewport";
import type { ClinGenItem } from "./fetch";
import type { ClinGenDisplay } from "./schema";

type Feature = {
  item: ClinGenItem;
  start: number;
  end: number;
  visible: boolean;
  label?: IntervalLabel;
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
          ? placeIntervalLabel(item.name, fontSize, { start, end }, viewport, { prefer: "right" })
          : undefined;
      return { item, start, end, visible, label };
    });

  if (display === "dense") {
    return { rows: [features], visibleRowCount: 1, hiddenCount: 0 };
  }
  const visible = (feature: Feature) => feature.visible;
  if (display === "full") {
    return fullViewportRows(features, visible, maxRows);
  }

  const packed = packViewportRows(features, labeledBounds, visible, { gap: intervalLabelGap });
  return { ...packed, hiddenCount: 0 };
}
