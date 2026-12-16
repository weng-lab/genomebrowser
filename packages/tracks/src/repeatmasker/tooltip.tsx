import { BigRmskTooltip, BigRmskSummaryTooltip } from "./joined/tooltip";
import { StandardRepeatMaskerTooltip } from "./standard/tooltip";
import type { RepeatMaskerItem } from "./types";

export function RepeatMaskerTooltip({ item }: { item: RepeatMaskerItem }) {
  // Identify the hovered result itself, even if the view changed since hover began.
  if ("alignedBlocks" in item) {
    return <BigRmskTooltip item={item} />;
  }
  if (item.kind === "joined-summary") {
    return <BigRmskSummaryTooltip item={item} />;
  }
  return <StandardRepeatMaskerTooltip item={item} />;
}
