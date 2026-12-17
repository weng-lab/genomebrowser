import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { BigBedIntervalCoverage } from "../shared/bigBedIntervalCoverage";
import { IntervalTrackRows } from "../shared/intervalTrackRows";
import type { IntervalDisplay } from "../shared/layout/intervalRows";
import { DgvDetails } from "./details";
import { variantColor, variantId, variantType } from "./presentation";
import type { DgvConfig, DgvVariant } from "./schema";
import type { DgvData } from "./source";

type Props = TrackRendererProps<DgvConfig, DgvData>;
const messages = {
  density: "DGV variant density · zoom in for details",
  empty: "No DGV variants in view",
  zoom: "Zoom in to see DGV variants",
};

export const DenseDgv = (props: Props) => <DgvTrack {...props} display="dense" />;
export const SquishedDgv = (props: Props) => <DgvTrack {...props} display="squish" />;
export const PackedDgv = (props: Props) => <DgvTrack {...props} display="pack" />;
export const FullDgv = (props: Props) => <DgvTrack {...props} display="full" />;

function DgvTrack({ data, config, ...props }: Props & { display: IntervalDisplay }) {
  const { variantFilter, colorMode } = config;
  if (data.kind !== "items") {
    return (
      <BigBedIntervalCoverage
        {...props}
        data={variantFilter === "all" ? data : { kind: "zoom-in" }}
        graphHeight={24}
        messages={messages}
      />
    );
  }
  return (
    <IntervalTrackRows
      {...props}
      config={config}
      items={
        variantFilter === "all"
          ? data.items
          : data.items.filter((item) => item.category === variantFilter)
      }
      featureLabel={(item) => [variantId(item)]}
      accessibleName={(item) => `${variantId(item)}, ${variantType(item)}`}
      featureColor={(item, color) => variantColor(item, colorMode, color)}
      renderGlyph={goldBlocks}
      renderDetails={(item, close) => <DgvDetails item={item} onClose={close} />}
      includeBoundaryInsertions
      minHitWidth={1}
      emptyMessage={messages.empty}
      itemPlural="variants"
    />
  );
}

function goldBlocks({
  item,
  x,
  start,
  end,
  height,
  color,
}: {
  item: DgvVariant;
  x: (position: number) => number;
  start: number;
  end: number;
  height: number;
  color: string;
}) {
  if (item.kind !== "gold" || item.blockCount === 0) return undefined;

  const drawnBlocks = new Set<string>();
  return (
    <g pointerEvents="none">
      <line x1={start} x2={end} y1={height / 2} y2={height / 2} stroke={color} />
      {item.chromStarts.slice(0, item.blockCount).map((offset, index) => {
        const size = item.blockSizes[index];
        if (!size || offset + size > item.end - item.start) return null;
        const key = `${offset}:${size}`;
        if (drawnBlocks.has(key)) return null;
        drawnBlocks.add(key);
        const begin = x(item.start + offset);
        const blockWidth = Math.max(1, x(item.start + offset + size) - begin);
        return (
          <rect
            key={key}
            x={Math.min(begin, end - blockWidth)}
            y={height * 0.16}
            width={blockWidth}
            height={height * 0.68}
            fill={color}
          />
        );
      })}
    </g>
  );
}
