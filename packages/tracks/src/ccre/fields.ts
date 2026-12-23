import { formatGenomicInterval, type TrackTooltipProps } from "../shared/tooltips";
import type { CcreBigBedRow } from "./types";

/**
 * SCREEN's names for the cCRE class codes in the cCRE files that it doesn't show as written.
 * Any other code, such as CA-CTCF or High-H3K27ac, keeps its code.
 */
const ccreClassNames = new Map([
  ["PLS", "Promoter"],
  ["pELS", "Proximal Enhancer"],
  ["dELS", "Distal Enhancer"],
  ["Low-DNase", "Low CA"],
  ["CA-only", "CA"],
]);

export function ccreFields(item: CcreBigBedRow): TrackTooltipProps {
  return {
    title: item.name,
    titleColor: item.color,
    rows: [
      { label: "Classification", value: ccreClassNames.get(item.ccreClass) ?? item.ccreClass },
      { label: "Location", value: formatGenomicInterval(item.start, item.end, item.chromosome) },
    ],
  };
}
