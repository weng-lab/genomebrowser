import type { GenomicRegion } from "@weng-lab/genomebrowser";

import { bed12Blocks } from "./bed12";
import type { Bed12Interval } from "./bed12";

/** Draws BED12 blocks and the thin connector in logical SVG coordinates. */
export function Bed12Glyph({
  item,
  x,
  rowHeight,
  color,
  region,
}: {
  item: Bed12Interval;
  x: (base: number) => number;
  rowHeight: number;
  color: string;
  region: GenomicRegion;
}) {
  const thin = rowHeight * 0.5;
  const thick = rowHeight * 0.9;
  const blocks = bed12Blocks(item);
  return (
    <g fill={color} pointerEvents="none">
      {blocks.length > 1 && (
        <line
          x1={x(Math.max(region.start, item.start))}
          x2={x(Math.min(region.end, item.end))}
          y1={rowHeight / 2}
          y2={rowHeight / 2}
          stroke={color}
        />
      )}
      {blocks.map(({ start, end }) => {
        const left = Math.max(region.start, start);
        const right = Math.min(region.end, end);
        if (left >= right) {
          return null;
        }
        const total = Math.max(1, x(right) - x(left));
        const thickLeft = Math.max(left, item.thickStart);
        const thickRight = Math.min(right, item.thickEnd);
        return (
          <g key={`${start}:${end}`}>
            <rect x={x(left)} y={(rowHeight - thin) / 2} width={total} height={thin} />
            {thickLeft < thickRight && (
              <rect
                x={x(thickLeft)}
                y={(rowHeight - thick) / 2}
                width={Math.max(1, x(thickRight) - x(thickLeft))}
                height={thick}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}
