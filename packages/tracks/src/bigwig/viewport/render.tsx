import { useMemo } from "react";
import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { lighten, SignalHoverOverlay, type SignalPoint } from "../../shared/signal";
import { ValueLabels } from "../../shared/ValueLabels";
import type { BigWigConfig } from "../schema";
import { densePaths, fullPaths } from "./paths";
import type { SignalWindow } from "./protocol";

type Props = TrackRendererProps<BigWigConfig, SignalWindow>;

function Hover({ data, width, height, config }: Props) {
  // Allocate a point only when the pointer changes bins. The overlay uses
  // reference equality to suppress repeated host callbacks within a pixel.
  const pointAt = useMemo(() => {
    let last: SignalPoint | undefined;
    return (mouseX: number) => {
      const n = data.high.length;
      const x = Math.max(0, Math.min(n - 1, Math.floor(mouseX * (n / width))));
      const empty = Number.isNaN(data.high[x]);
      const gap = config.fillWithZero ? 0 : null;
      if (last?.x !== x)
        last = { x, min: empty ? gap : data.low[x], max: empty ? gap : data.high[x] };
      return { x, tooltip: last, interaction: last.max === null ? undefined : last };
    };
  }, [config.fillWithZero, data, width]);
  return (
    <SignalHoverOverlay<SignalPoint, BigWigConfig>
      width={width}
      height={height}
      pointAt={pointAt}
    />
  );
}

export function TiledBigWig(props: Props) {
  const { data, color, width, height, config } = props;
  const { scale, high, low, above, below } = useMemo(
    () => fullPaths(data, config, height),
    [data, config, height],
  );
  return (
    <g>
      <line
        x1={0}
        x2={width}
        y1={scale.baseline}
        y2={scale.baseline}
        stroke="#dddddd"
        strokeWidth={1}
      />
      {low && <path d={low} fill={lighten(color, 0.2)} />}
      <path d={high} fill={color} />
      {above && <path d={above} fill="none" stroke={config.clampIndicatorColor} strokeWidth={1} />}
      {below && <path d={below} fill="none" stroke={config.clampIndicatorColor} strokeWidth={1} />}
      <ValueLabels height={height} ticks={scale.ticks} />
      <Hover {...props} />
    </g>
  );
}

export function TiledDenseBigWig(props: Props) {
  const { data, color, config, height } = props;
  const paths = useMemo(
    () =>
      Array.from(densePaths(data, config, height, color), ([fill, d]) => (
        <path key={fill} fill={fill} d={d} pointerEvents="none" />
      )),
    [data, config, color, height],
  );
  return (
    <g>
      {paths}
      <Hover {...props} />
    </g>
  );
}
