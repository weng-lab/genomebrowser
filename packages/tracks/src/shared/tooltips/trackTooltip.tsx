import { useTheme } from "@mui/material/styles";
import { useLayoutEffect, useRef, useState } from "react";

const paddingX = 10;
const paddingY = 8;
const rowHeight = 17;
const minimumValueX = 84;
const columnGap = 8;
const coloredLabelPadding = 6;

export type TrackTooltipRow = {
  label: string;
  value: string;
  color?: string;
};

export type TrackTooltipProps = {
  title?: string;
  titleColor?: string;
  rows: readonly TrackTooltipRow[];
};

/** A compact, theme-aware tooltip surface for content rendered inside the browser SVG. */
export function TrackTooltip({ title, titleColor, rows }: TrackTooltipProps) {
  const theme = useTheme();
  const contentRef = useRef<SVGGElement>(null);
  const contentHeight = (title ? 20 : 0) + Math.max(rows.length, 1) * rowHeight;
  const [contentWidth, setContentWidth] = useState(160);
  const [valueX, setValueX] = useState(minimumValueX);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    let nextValueX = minimumValueX;
    for (const label of content.querySelectorAll<SVGTextElement>("[data-tooltip-label]")) {
      const { x, width } = label.getBBox();
      const padding = label.dataset.tooltipLabel === "colored" ? coloredLabelPadding : 0;
      nextValueX = Math.max(nextValueX, Math.ceil(x + width) + padding + columnGap);
    }
    if (valueX !== nextValueX) {
      setValueX(nextValueX);
      return;
    }
    setContentWidth(content.getBBox().width);
  }, [rows, title, titleColor, valueX]);

  return (
    <g role="tooltip" style={{ pointerEvents: "none" }}>
      <rect
        x={-paddingX}
        y={-paddingY}
        width={contentWidth + paddingX * 2}
        height={contentHeight + paddingY * 2}
        rx={theme.shape.borderRadius}
        fill={theme.palette.background.paper}
        stroke={theme.palette.divider}
        style={{ filter: "drop-shadow(0 2px 4px rgb(0 0 0 / 0.18))" }}
      />
      <g ref={contentRef}>
        {title ? (
          <>
            {titleColor ? (
              <rect x={0} y={1} width={10} height={10} rx={2} fill={titleColor} />
            ) : null}
            <text
              x={titleColor ? 16 : 0}
              y={1}
              fill={theme.palette.text.primary}
              dominantBaseline="hanging"
              fontSize={12}
            >
              {title}
            </text>
          </>
        ) : null}
        <g transform={`translate(0 ${title ? 20 : 0})`}>
          {rows.map((row, index) => {
            const y = index * rowHeight + rowHeight / 2;
            const labelX = row.color ? 8 : 0;
            return (
              <g key={`${row.label}-${index}`}>
                {row.color ? (
                  <>
                    <rect
                      x={0}
                      y={index * rowHeight + 1}
                      width={valueX - columnGap}
                      height={rowHeight - 2}
                      rx={2}
                      fill={row.color}
                      fillOpacity={0.12}
                    />
                    <rect
                      x={0}
                      y={index * rowHeight + 1}
                      width={3}
                      height={rowHeight - 2}
                      rx={1.5}
                      fill={row.color}
                    />
                  </>
                ) : null}
                <text
                  data-tooltip-label={row.color ? "colored" : "plain"}
                  x={labelX}
                  y={y}
                  fill={theme.palette.text.secondary}
                  dominantBaseline="middle"
                  fontSize={11}
                >
                  {row.label}
                </text>
                <text
                  x={valueX}
                  y={y}
                  fill={theme.palette.text.primary}
                  dominantBaseline="middle"
                  fontSize={11}
                >
                  {row.value}
                </text>
              </g>
            );
          })}
        </g>
      </g>
    </g>
  );
}
