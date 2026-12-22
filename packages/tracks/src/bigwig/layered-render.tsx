import {
  TrackLabel,
  type GenomicRegion,
  type TrackRendererProps,
  type TrackTooltipComponent,
} from "@weng-lab/genomebrowser";
import { useMemo } from "react";
import { ValueLabels } from "../shared/ValueLabels";
import {
  createSignalScale,
  getPointAtMouseX,
  hasSignalData,
  SignalHoverOverlay,
  type SignalPoint,
} from "../shared/signal";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import { clampPaths, renderClampTicks } from "./clamp";
import { applyFillWithZero, getBigWigRange, resolveBigWigRange } from "./helpers";
import { binSignals, smoothBins, type SignalBin } from "./layered-bins";
import type { SignalSeries } from "./layered-fetch";
import { seriesLabel, windowLabels, type BigWigConfig, type SignalSource } from "./schema";

type HoverValue = { label: string; color: string; bin?: SignalBin; error?: true };
export type SignalHover = SignalPoint & { location: string; values: HoverValue[] };
type Props = TrackRendererProps<BigWigConfig, SignalSeries[]>;
type RenderedSeries =
  | { source: SignalSource; bins: SignalBin[]; rendered: SignalBin[] }
  | { source: SignalSource; error: true };
const denseHeight = 11;
const tooltipLimit = 12;
const number = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });

export function SignalPlot({
  config,
  color,
  data,
  region: { chromosome, start, end },
  visibleRegion,
  width,
  height,
  dense,
}: Props & { dense: boolean }) {
  const plotHeight = dense ? Math.min(denseHeight, height) : height;
  const top = (height - plotHeight) / 2;
  const layered = !!config.signal?.overlays.length;
  const { windowing = "mean", smoothing = 0, graphType = "bar", fillWithZero } = config;
  const series = useMemo(
    (): RenderedSeries[] =>
      data.map((entry) => {
        if ("error" in entry) return entry;
        const bins = binSignals(entry.records, { chromosome, start, end }, width, windowing);
        const rendered = fillWithZero ? bins.map((bin) => ({ ...bin })) : bins;
        if (fillWithZero) applyFillWithZero(rendered);
        return { source: entry.source, bins, rendered: smoothBins(rendered, smoothing) };
      }),
    [data, chromosome, start, end, width, windowing, smoothing, fillWithZero],
  );
  const { first, last } = visibleBinBounds(start, end, width, visibleRegion);
  const visibleSignals = useMemo(
    () =>
      series.flatMap((entry) => ("rendered" in entry ? [entry.rendered.slice(first, last)] : [])),
    [series, first, last],
  );
  const visible = useMemo(
    () => ({
      automatic: getBigWigRange(visibleSignals, true),
      hasData: visibleSignals.some((bins) => bins.some(hasSignalData)),
    }),
    [visibleSignals],
  );
  const { min, max } = resolveBigWigRange(visible.automatic, config.yRange ?? config.defaultRange);
  const scale = useMemo(() => createSignalScale({ min, max }, plotHeight), [min, max, plotHeight]);
  const paths = useMemo(
    () =>
      series.flatMap((entry) => {
        if (!("rendered" in entry)) return [];
        const { source, rendered } = entry;
        const step = width / rendered.length;
        return [
          {
            source,
            glyphs: signalPaths(rendered, scale, step, graphType),
            clamp: clampPaths(rendered, scale, step),
          },
        ];
      }),
    [series, scale, width, graphType],
  );
  const clips = useMemo(
    () => ({
      high: paths.map(({ clamp }) => clamp.high).join(""),
      low: paths.map(({ clamp }) => clamp.low).join(""),
    }),
    [paths],
  );
  const pointAt = useMemo(
    () => signalHover(series, chromosome, width, layered ? undefined : color),
    [series, chromosome, width, layered, color],
  );
  const { hasData } = visible;
  const notice = signalNotice(series, hasData);

  return (
    <g transform={`translate(0 ${top})`}>
      <g style={{ isolation: "isolate" }}>
        {paths.map(({ source, glyphs }) => {
          const fill = layered ? source.color : color;
          return (
            <g
              key={source.id}
              data-signal-source={source.id}
              style={layered ? { mixBlendMode: "multiply" } : undefined}
            >
              <path d={glyphs.positive} fill={fill} />
              <path d={glyphs.negative} fill={config.negativeColor ?? fill} />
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
      {hasData &&
        config.referenceLine !== undefined &&
        config.referenceLine >= min &&
        config.referenceLine <= max && (
          <line
            x1={0}
            x2={width}
            y1={scale.y(config.referenceLine)}
            y2={scale.y(config.referenceLine)}
            stroke="#7791b3"
            strokeDasharray="3 2"
          />
        )}
      {config.showClampIndicators &&
        (clips.high || clips.low) &&
        renderClampTicks(clips, config.clampIndicatorColor)}
      {!dense && hasData && <ValueLabels height={plotHeight} ticks={scale.ticks} />}
      {notice && (
        <TrackLabel anchor="center" overflow="truncate" y={hasData ? 6 : plotHeight / 2}>
          {notice}
        </TrackLabel>
      )}
      <SignalHoverOverlay<SignalHover, BigWigConfig>
        width={width}
        height={plotHeight}
        pointAt={pointAt}
      />
    </g>
  );
}

function signalNotice(series: RenderedSeries[], hasData: boolean) {
  const failed = series.filter((entry) => "error" in entry);
  if (failed.length)
    return `Unavailable: ${failed.map(({ source }) => seriesLabel(source)).join(", ")}`;
  if (!series.length) return "No signals selected";
  if (!hasData) return "No signal in this region";
}

function visibleBinBounds(start: number, end: number, width: number, view: GenomicRegion) {
  const count = Math.max(1, Math.floor(width));
  const pixelsPerBase = count / (end - start);
  return {
    first: Math.min(count, Math.max(0, Math.floor((view.start - start) * pixelsPerBase))),
    last: Math.min(count, Math.max(0, Math.ceil((view.end - start) * pixelsPerBase))),
  };
}

/** Build a tooltip only when entering a new bin. Callbacks only receive measured bins. */
function signalHover(
  series: RenderedSeries[],
  chromosome: string,
  width: number,
  singleColor?: string,
) {
  const first = series.find((entry) => "bins" in entry);
  let previous: { x: number; tooltip: SignalHover; interaction?: SignalHover } | undefined;
  return (x: number) => {
    if (!first || !("bins" in first)) return;
    const point = getPointAtMouseX(first.bins, x, width);
    if (!point) return;
    if (previous?.tooltip.x === point.x) return previous;

    const bin = first.bins[point.x];
    const values: HoverValue[] = [];
    let min: number | null = null;
    let max: number | null = null;
    for (const entry of series) {
      const source = { label: seriesLabel(entry.source), color: singleColor ?? entry.source.color };
      if ("error" in entry) {
        values.push({ ...source, error: true });
        continue;
      }
      const value = entry.bins[point.x];
      if (value.min !== null) min = min === null ? value.min : Math.min(min, value.min);
      if (value.max !== null) max = max === null ? value.max : Math.max(max, value.max);
      values.push({ ...source, bin: value });
    }
    const tooltip = {
      x: bin.x,
      min,
      max,
      location: formatGenomicInterval(bin.start, bin.end, chromosome),
      values,
    };
    previous = {
      x: bin.x * (width / first.bins.length),
      tooltip,
      interaction: hasSignalData(tooltip) ? tooltip : undefined,
    };
    return previous;
  };
}

function signalPaths(
  bins: SignalBin[],
  scale: ReturnType<typeof createSignalScale>,
  step: number,
  graphType: NonNullable<BigWigConfig["graphType"]>,
) {
  let positive = "";
  let negative = "";
  function add(value: number, x: number) {
    const y = scale.y(value);
    const pointHeight = Math.min(1, scale.height);
    const mark =
      graphType === "points"
        ? `M${x},${Math.min(scale.height - pointHeight, Math.max(0, y - pointHeight / 2))}h${step}v${pointHeight}h${-step}Z`
        : `M${x},${scale.baseline}V${y}h${step}V${scale.baseline}Z`;
    if (value < 0) negative += mark;
    else positive += mark;
  }
  for (const bin of bins) {
    if (bin.min === null || bin.max === null) continue;
    const x = bin.x * step;
    if (graphType === "points") {
      add(bin.min, x);
      if (bin.max !== bin.min) add(bin.max, x);
    } else {
      if (bin.max >= 0) add(bin.max, x);
      if (bin.min < 0) add(bin.min, x);
    }
  }
  return { positive, negative };
}

function hoverValue({ bin, error }: HoverValue, window: NonNullable<BigWigConfig["windowing"]>) {
  if (error) return "Unavailable";
  if (!bin || bin.min === null || bin.max === null) return "No data";
  const formatted =
    bin.min === bin.max
      ? number.format(bin.min)
      : `${number.format(bin.min)} to ${number.format(bin.max)}`;
  return bin.raw ? formatted : `${windowLabels[window]} ${formatted}`;
}

export const SignalTooltip: TrackTooltipComponent<SignalHover, BigWigConfig> = ({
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
        value: hoverValue(value, context.config.windowing ?? "mean"),
      })),
      ...(item.values.length > tooltipLimit
        ? [{ label: "Other signals", value: `${item.values.length - tooltipLimit} more selected` }]
        : []),
    ]}
  />
);
