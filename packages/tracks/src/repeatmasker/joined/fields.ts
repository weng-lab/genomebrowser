import { formatGenomicInterval, type TrackTooltipProps } from "../../shared/tooltips";
import { repeatColor } from "./presentation";
import type { BigRmskRepeat, BigRmskSummaryItem } from "./types";

export function bigRmskFields(item: BigRmskRepeat): TrackTooltipProps {
  return {
    title: item.repeatName,
    titleColor: repeatColor(item),
    rows: [
      { label: "Class", value: item.repeatClass },
      ...(item.repeatFamily ? [{ label: "Family", value: item.repeatFamily }] : []),
      {
        label: "Aligned region",
        value: formatGenomicInterval(item.thickStart, item.thickEnd, item.chromosome),
      },
      { label: "Strand", value: item.strand },
      { label: "Divergence", value: `${item.score / 10}%` },
      { label: "Fragments", value: String(item.alignedBlocks.length) },
      { label: "Repeat ID", value: String(item.id) },
    ],
  };
}

export function bigRmskSummaryFields(item: BigRmskSummaryItem): TrackTooltipProps {
  return {
    title: "Joined repeat coverage summary",
    rows: [
      {
        label: "Indexed region",
        value: formatGenomicInterval(item.start, item.end, item.chromosome),
      },
      { label: "Covered bases (estimated)", value: item.validCount.toFixed(2) },
      { label: "Mean overlapping indexed intervals", value: item.mean.toFixed(2) },
      {
        label: "Coverage basis",
        value: "Indexed visualization bounds; not exact aligned-fragment coverage",
      },
      { label: "Details", value: "Zoom in to inspect joined repeat fragments" },
    ],
  };
}
