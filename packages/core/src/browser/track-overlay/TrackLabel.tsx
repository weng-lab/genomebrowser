import { TrackOverlay } from "./TrackOverlay";

export type TrackLabelProps = {
  children: string | number;
  inset?: number;
  overflow?: "hide" | "truncate";
  variant?: "badge" | "plain";
  fontSize?: number;
} & (
  | { anchor: "top-left" | "top-right" | "bottom-left" | "bottom-right"; y?: never }
  | { anchor: "left" | "right"; y: number }
  | { anchor: "center"; y?: number }
);

/** A fixed, non-interactive label in visible plot coordinates. */
export function TrackLabel({
  children,
  anchor,
  y,
  inset = 4,
  overflow = "hide",
  variant = "badge",
  fontSize = 10,
}: TrackLabelProps) {
  const text = String(children);
  const characters = Array.from(text);
  const plain = variant === "plain";
  const padding = plain ? 0 : 4;
  const right = anchor.endsWith("right");
  const center = anchor === "center";
  return (
    <TrackOverlay>
      {({ width, height }) => {
        if (height <= 0 || fontSize <= 0 || !Number.isFinite(fontSize)) {
          return null;
        }
        const naturalHeight = plain ? fontSize : fontSize * 1.4;
        const labelHeight =
          overflow === "truncate" ? Math.min(naturalHeight, height) : naturalHeight;
        const textSize = (labelHeight / naturalHeight) * fontSize;
        const characterWidth = textSize * 0.61;
        const capacity = Math.floor((width - (inset + padding) * 2) / characterWidth);
        const truncated = characters.length > capacity;
        if (height < labelHeight || capacity < 1 || (truncated && overflow === "hide")) {
          return null;
        }
        const displayed = truncated ? `${characters.slice(0, capacity - 1).join("")}…` : text;
        const labelWidth =
          (truncated ? capacity : characters.length) * characterWidth + padding * 2;
        const centerY = y ?? (center ? height / 2 : anchor.startsWith("top") ? 0 : height);
        if (!Number.isFinite(centerY)) {
          return null;
        }
        const top = Math.max(0, Math.min(height - labelHeight, centerY - labelHeight / 2));
        const left = center ? (width - labelWidth) / 2 : right ? width - inset - labelWidth : inset;
        const textX = !plain || center ? left + labelWidth / 2 : right ? width - inset : inset;
        const textAnchor = !plain || center ? "middle" : right ? "end" : "start";
        return (
          <g pointerEvents={truncated ? "auto" : undefined}>
            {truncated && <title>{text}</title>}
            {!plain && (
              <rect
                x={left}
                y={top}
                width={labelWidth}
                height={labelHeight}
                rx={2}
                fill="white"
                fillOpacity={0.8}
              />
            )}
            <text
              aria-label={truncated ? text : undefined}
              x={textX}
              y={top + labelHeight / 2 + (plain ? 0 : textSize * 0.3)}
              textAnchor={textAnchor}
              dominantBaseline={plain ? "central" : undefined}
              fontSize={textSize}
              fill={plain ? "currentColor" : "#111"}
              fontFamily={plain ? undefined : "monospace"}
            >
              {displayed}
            </text>
          </g>
        );
      }}
    </TrackOverlay>
  );
}
