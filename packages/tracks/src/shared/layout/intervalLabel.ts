import type { HorizontalBounds } from ".";

export const intervalLabelGap = 4;

export function intervalLabelWidth(text: string, fontSize: number, averageCharacterWidth = 0.65) {
  return text.length * fontSize * averageCharacterWidth;
}

export type IntervalLabel = {
  text: string;
  x: number;
  anchor: "start" | "end";
  width: number;
  interior?: true;
};

export function placeIntervalLabel(
  text: string,
  fontSize: number,
  feature: HorizontalBounds,
  viewport: HorizontalBounds,
  {
    prefer,
    gap = intervalLabelGap,
    averageCharacterWidth,
    allowInterior = false,
  }: {
    prefer: "left" | "right";
    gap?: number;
    averageCharacterWidth?: number;
    allowInterior?: boolean;
  },
): IntervalLabel | undefined {
  const width = intervalLabelWidth(text, fontSize, averageCharacterWidth);
  const left = feature.start - gap;
  const right = feature.end + gap;
  const leftLabel: IntervalLabel | undefined =
    left - width >= viewport.start ? { text, x: left, width, anchor: "end" } : undefined;
  const rightLabel: IntervalLabel | undefined =
    right + width <= viewport.end ? { text, x: right, width, anchor: "start" } : undefined;
  const exterior = prefer === "left" ? (leftLabel ?? rightLabel) : (rightLabel ?? leftLabel);
  if (exterior || !allowInterior) return exterior;

  const x = Math.max(feature.start, viewport.start) + gap;
  if (x + width + gap <= Math.min(feature.end, viewport.end)) {
    return { text, x, anchor: "start", width, interior: true };
  }
}

/** Include the label's footprint without shrinking features that carry an interior label. */
export function labeledBounds({ start, end, label }: HorizontalBounds & { label?: IntervalLabel }) {
  return {
    start: label?.anchor === "end" ? Math.min(start, label.x - label.width) : start,
    end: label?.anchor === "start" && !label.interior ? Math.max(end, label.x + label.width) : end,
  };
}
