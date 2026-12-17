import { bedTooltipRows, formatOptionalBedValue, type TrackTooltipProps } from "../shared/tooltips";
import type { BigBedRow } from "./types";

export function bigBedFields(item: BigBedRow): TrackTooltipProps {
  return { title: formatOptionalBedValue(item.name), rows: bedTooltipRows(item) };
}
