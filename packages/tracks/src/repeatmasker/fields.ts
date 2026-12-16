import type { TrackTooltipProps } from "../shared/tooltips";
import { bigRmskFields, bigRmskSummaryFields } from "./joined/fields";
import { standardRepeatMaskerFields } from "./standard/fields";
import type { RepeatMaskerItem } from "./types";

/** What a repeat or coverage summary shows in its tooltip and details. */
export function repeatMaskerFields(item: RepeatMaskerItem): TrackTooltipProps {
  // Identify the hovered result itself, even if the view changed since hover began.
  if ("alignedBlocks" in item) return bigRmskFields(item);
  if (item.kind === "joined-summary") return bigRmskSummaryFields(item);
  return standardRepeatMaskerFields(item);
}
