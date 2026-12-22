import {
  TrackLabel,
  type TrackRendererProps,
  type TrackTooltipComponent,
} from "@weng-lab/genomebrowser";
import { useMemo } from "react";
import { ValueLabels } from "../shared/ValueLabels";
import { createSignalScale, getPointAtMouseX, SignalHoverOverlay } from "../shared/signal";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import { viewportWidth } from "../shared/viewport";
import { binSignals, signalRange, smoothBins, type SignalBin } from "./bins";
import type { SignalSeries } from "./fetch";
import { seriesLabel, type SignalConfig } from "./schema";

type HoverValue = { label: string; color: string; bin?: SignalBin; error?: true };
export type SignalHover = { location: string; values: HoverValue[] };
type Props = TrackRendererProps<SignalConfig, SignalSeries[]>;
const denseHeight = 11;
const tooltipLimit = 12;
const number = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });
const windowLabels = { mean: "Mean", max: "Maximum", min: "Minimum", extrema: "Min–max" };

export const FullSignal = (props: Props) => <SignalPlot {...props} dense={false} />;
export const DenseSignal = (props: Props) => <SignalPlot {...props} dense />;

function SignalPlot({
  config,
  color,
  data,
  region,
  visibleRegion,
  width,
  height,
  dense,
}: Props & { dense: boolean }) {
  const plotHeight = dense ? Math.min(denseHeight, height) : height;
  const top = (height - plotHeight) / 2;
  const layered = config.sources.length > 1;
  const series = useMemo(
    () =>
      data.map((entry) =>
        "records" in entry
          ? {
              ...entry,
              bins: binSignals(entry.records, region, width, config.windowing),
            }
          : entry,
      ),
    [data, region, width, config.windowing],
  );
  const range = useMemo(() => {
    const visibleWidth = viewportWidth(region, visibleRegion, width);
    return signalRange(
      data.flatMap((entry) =>
        "records" in entry
          ? [
              smoothBins(
                binSignals(entry.records, visibleRegion, visibleWidth, config.windowing),
                config.smoothing,
              ),
            ]
          : [],
      ),
      config,
    );
  }, [config, data, region, visibleRegion, width]);
  const scale = createSignalScale(range, plotHeight);
  const failed = data.filter((entry) => "error" in entry);
  const hasData = series.some(
    (entry) => "bins" in entry && entry.bins.some(({ min }) => min !== null),
  );
  const notice = failed.length
    ? `Unavailable: ${failed.map(({ source }) => seriesLabel(source)).join(", ")}`
    : data.length === 0
      ? "No signals selected"
      : !hasData
        ? "No signal in this region"
        : undefined;

  function pointAt(x: number) {
    const values: HoverValue[] = series.map((entry) => ({
      label: seriesLabel(entry.source),
      color: layered ? entry.source.color : color,
      ...("bins" in entry ? { bin: getSignalBin(entry.bins, x, width) } : { error: true as const }),
    }));
    const bin = values.find((value) => value.bin !== undefined)?.bin;
    if (!bin) return;
    const tooltip = {
      location: formatGenomicInterval(bin.start, bin.end, region.chromosome),
      values,
    };
    return { x: bin.x, tooltip, interaction: tooltip };
  }

  return (
    <g transform={`translate(0 ${top})`}>
      <g style={{ isolation: "isolate" }}>
        {series.map((entry) => {
          if (!("bins" in entry)) return null;
          const fill = layered ? entry.source.color : color;
          const paths = signalPaths(
            smoothBins(entry.bins, config.smoothing),
            scale,
            width,
            config.graphType,
          );
          return (
            <g
              key={entry.source.id}
              data-signal-source={entry.source.id}
              style={layered ? { mixBlendMode: "multiply" } : undefined}
            >
              <path d={paths.positive} fill={fill} />
              <path d={paths.negative} fill={config.negativeColor ?? fill} />
            </g>
          );
        })}
      </g>
      {hasData && (
        <line
          x1={0}
          x2={width}
          y1={scale.baseline}
          y2={scale.baseline}
          stroke="#b4b7bc"
          strokeWidth={0.5}
        />
      )}
      {config.referenceLine !== undefined &&
        config.referenceLine >= range.min &&
        config.referenceLine <= range.max && (
          <line
            x1={0}
            x2={width}
            y1={scale.y(config.referenceLine)}
            y2={scale.y(config.referenceLine)}
            stroke="#7791b3"
            strokeDasharray="3 2"
          />
        )}
      {!dense && hasData && <ValueLabels height={plotHeight} ticks={scale.ticks} />}
      {notice && (
        <TrackLabel anchor="center" overflow="truncate" y={hasData ? 6 : plotHeight / 2}>
          {notice}
        </TrackLabel>
      )}
      <SignalHoverOverlay<SignalHover, SignalConfig>
        width={width}
        height={plotHeight}
        pointAt={pointAt}
      />
    </g>
  );
}

function getSignalBin(bins: SignalBin[], x: number, width: number) {
  const point = getPointAtMouseX(bins, x, width);
  return point && bins[point.x];
}

function signalPaths(
  bins: SignalBin[],
  scale: ReturnType<typeof createSignalScale>,
  width: number,
  graphType: SignalConfig["graphType"],
) {
  const step = width / bins.length;
  let positive = "";
  let negative = "";
  function glyph(value: number, x: number) {
    const y = scale.y(value);
    if (graphType === "points") return `M${x},${Math.max(0, y - 0.5)}h${step}v1h${-step}Z`;
    return `M${x},${scale.baseline}V${y}h${step}V${scale.baseline}Z`;
  }
  for (const bin of bins) {
    if (bin.max !== null && bin.max >= 0) positive += glyph(bin.max, bin.x * step);
    if (bin.min !== null && bin.min < 0) negative += glyph(bin.min, bin.x * step);
  }
  return { positive, negative };
}

function hoverValue({ bin, error }: HoverValue, window: SignalConfig["windowing"]) {
  if (error) return "Unavailable";
  if (!bin || bin.min === null || bin.max === null) return "No data";
  const formatted =
    bin.min === bin.max
      ? number.format(bin.min)
      : `${number.format(bin.min)} to ${number.format(bin.max)}`;
  return bin.raw ? formatted : `${windowLabels[window]} ${formatted}`;
}

export const SignalTooltip: TrackTooltipComponent<SignalHover, SignalConfig> = ({
  item,
  context,
}) => (
  <TrackTooltip
    title={context.base.title}
    rows={[
      { label: "Position", value: item.location },
      ...item.values.slice(0, tooltipLimit).map((value) => ({
        label: value.label,
        color: value.color,
        value: hoverValue(value, context.config.windowing),
      })),
      ...(item.values.length > tooltipLimit
        ? [{ label: "Other signals", value: `${item.values.length - tooltipLimit} more selected` }]
        : []),
    ]}
  />
);
