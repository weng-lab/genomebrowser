import { formatGenomicInterval, type TrackTooltipProps } from "../shared/tooltips";
import type { CcreBigBedRow } from "./types";

/**
 * SCREEN's names for the cCRE class codes it doesn't show as written, from SCREEN's
 * `CLASS_DESCRIPTIONS`. Any other code, such as CA-CTCF, keeps its code.
 */
const ccreClassNames = new Map([
  ["PLS", "Promoter"],
  ["pELS", "Proximal Enhancer"],
  ["dELS", "Distal Enhancer"],
  ["InActive", "Low CA"],
  ["noclass", "Unclassified"],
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
