import type { HorizontalBounds } from ".";

export const intervalLabelGap = 4;

export function intervalLabelWidth(text: string, fontSize: number, averageCharacterWidth = 0.65) {
  return text.length * fontSize * averageCharacterWidth;
}

export type IntervalLabel = { text: string; x: number; anchor: "start" | "end"; width: number };

export function placeIntervalLabel(
  text: string,
  fontSize: number,
  feature: HorizontalBounds,
  viewport: HorizontalBounds,
  {
    prefer,
    gap = intervalLabelGap,
    averageCharacterWidth,
  }: {
    prefer: "left" | "right";
    gap?: number;
    averageCharacterWidth?: number;
  },
): IntervalLabel | undefined {
  const width = intervalLabelWidth(text, fontSize, averageCharacterWidth);
  const left = feature.start - gap;
  const right = feature.end + gap;
  const leftLabel: IntervalLabel | undefined =
    left - width >= viewport.start ? { text, x: left, width, anchor: "end" } : undefined;
  const rightLabel: IntervalLabel | undefined =
    right + width <= viewport.end ? { text, x: right, width, anchor: "start" } : undefined;
  return prefer === "left" ? (leftLabel ?? rightLabel) : (rightLabel ?? leftLabel);
}

/** Include the label's footprint without shrinking features that carry an interior label. */
export function labeledBounds({ start, end, label }: HorizontalBounds & { label?: IntervalLabel }) {
  return {
    start: label?.anchor === "end" ? Math.min(start, label.x - label.width) : start,
    end: label?.anchor === "start" ? Math.max(end, label.x + label.width) : end,
  };
}
