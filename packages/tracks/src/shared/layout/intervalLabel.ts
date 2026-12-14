export const intervalLabelGap = 4;

export function intervalLabelWidth(text: string, fontSize: number) {
  return text.length * fontSize * 0.65;
}

type Bounds = { start: number; end: number };
export type IntervalLabel = { text: string; x: number; anchor: "start" | "end"; width: number };

export function placeIntervalLabel(
  text: string,
  fontSize: number,
  feature: Bounds,
  viewport: Bounds,
  prefer: "left" | "right",
): IntervalLabel | undefined {
  const width = intervalLabelWidth(text, fontSize);
  const left = feature.start - intervalLabelGap;
  const right = feature.end + intervalLabelGap;
  const leftLabel: IntervalLabel | undefined =
    left - width >= viewport.start ? { text, x: left, width, anchor: "end" } : undefined;
  const rightLabel: IntervalLabel | undefined =
    right + width <= viewport.end ? { text, x: right, width, anchor: "start" } : undefined;
  return prefer === "left" ? (leftLabel ?? rightLabel) : (rightLabel ?? leftLabel);
}
