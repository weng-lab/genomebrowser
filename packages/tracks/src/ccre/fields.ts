import { formatGenomicInterval, type TrackTooltipProps } from "../shared/tooltips";
import type { CcreBigBedRow } from "./types";

export function ccreFields(item: CcreBigBedRow): TrackTooltipProps {
  return {
    title: item.name,
    titleColor: item.color,
    rows: [
      { label: "Classification", value: item.ccreClass },
      { label: "Location", value: formatGenomicInterval(item.start, item.end, item.chromosome) },
    ],
  };
}
