import { useMemo } from "react";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { GeneGlyph } from "../gene/render/glyph/GeneGlyph";
import { BigBedIntervalCoverage } from "../shared/bigBedIntervalCoverage";
import { IntervalTrackRows } from "../shared/intervalTrackRows";
import type { IntervalDisplay } from "../shared/layout/intervalRows";
import { GnomadDialog } from "./details";
import { featureLabels, featureName, filterGnomad, itemColor, variantShape } from "./presentation";
import type { GnomadConfig, GnomadItem } from "./schema";
import type { GnomadData } from "./source";

type Props = TrackRendererProps<GnomadConfig, GnomadData>;
const messages = {
  density: "gnomAD density · zoom in for details",
  empty: "No gnomAD annotations in view",
  zoom: "Zoom in to see gnomAD annotations",
};

export const DenseGnomad = (props: Props) => <GnomadTrack {...props} display="dense" />;
export const SquishedGnomad = (props: Props) => <GnomadTrack {...props} display="squish" />;
export const PackedGnomad = (props: Props) => <GnomadTrack {...props} display="pack" />;
export const FullGnomad = (props: Props) => <GnomadTrack {...props} display="full" />;

function GnomadTrack({ data, config, ...props }: Props & { display: IntervalDisplay }) {
  const {
    active: filtered,
    requiresDetail,
    items,
  } = useMemo(() => {
    const { active, requiresDetail, passes } = filterGnomad(config);
    return {
      active,
      requiresDetail,
      items: data.kind === "items" ? data.items.filter(passes) : [],
    };
  }, [data, config]);
  if (data.kind !== "items") {
    return (
      <BigBedIntervalCoverage
        {...props}
        data={requiresDetail ? { kind: "zoom-in" } : data}
        graphHeight={24}
        messages={{
          ...messages,
          density: filtered
            ? "gnomAD density (unfiltered) · zoom in for details"
            : messages.density,
          zoom: requiresDetail ? "Zoom in to apply gnomAD filters" : messages.zoom,
        }}
      />
    );
  }
  return (
    <IntervalTrackRows
      {...props}
      config={config}
      items={items}
      featureLabel={(item) => featureLabels(item, config)}
      accessibleName={featureName}
      featureColor={(item, color) => (config.colorMode === "source" ? itemColor(item) : color)}
      renderDetails={(item, close) => <GnomadDialog item={item} close={close} />}
      renderGlyph={(glyph) => <GnomadGlyph {...glyph} width={props.width} />}
      includeBoundaryInsertions
      minHitWidth={1}
      emptyMessage={filtered ? "No gnomAD annotations match the filters in view" : messages.empty}
      itemPlural="annotations"
    />
  );
}

function GnomadGlyph({
  item,
  x,
  start,
  end,
  width,
  height,
  color,
}: {
  item: GnomadItem;
  x: (position: number) => number;
  start: number;
  end: number;
  width: number;
  height: number;
  color: string;
}) {
  if (item.kind === "lof" || item.kind === "missense") {
    return (
      <GeneGlyph
        geometry={item.geometry}
        strand={item.strand}
        x={x}
        width={width}
        rowTop={0}
        rowHeight={height}
        color={color}
      />
    );
  }
  const center = height / 2;
  const blockHeight = height * 0.68;
  if (item.kind === "variant" && variantShape(item) === "Insertion") {
    return (
      <path
        d={`M${start},${center} L${end},${center} M${start},${center - blockHeight / 2} V${center + blockHeight / 2}`}
        stroke={color}
        strokeWidth={1}
        fill="none"
        pointerEvents="none"
      />
    );
  }
  const thickStart = Math.min(end, Math.max(start, x(item.thickStart)));
  const thickEnd = Math.min(end, Math.max(thickStart + 1, x(item.thickEnd)));
  const isDeletion = item.kind === "variant" && variantShape(item) === "Deletion";
  return (
    <g pointerEvents="none">
      <rect
        x={start}
        y={center - blockHeight / 4}
        width={end - start}
        height={blockHeight / 2}
        fill={color}
      />
      {item.thickStart < item.thickEnd && (
        <rect
          x={thickStart}
          y={center - blockHeight / 2}
          width={thickEnd - thickStart}
          height={blockHeight}
          fill={color}
          opacity={isDeletion ? 0.65 : 1}
        />
      )}
    </g>
  );
}
