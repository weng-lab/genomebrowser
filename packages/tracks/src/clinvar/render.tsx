import { useMemo, useState } from "react";
import { TrackLabel, useFeatureDetails, type TrackRendererProps } from "@weng-lab/genomebrowser";
import { bigLollyHeight } from "../shared/bigLollyLayout";
import { createGenomicXScale } from "../shared/coordinates";
import { useFeatureEvents, type FeatureEvents } from "../shared/featureEvents";
import { trackHeightFromRowCount, useTrackHeight } from "../shared/layout/rowLayout";
import { ClinVarCoverage, coverageHeight } from "./coverage";
import { ClinVarDetailsPane, ClinVarDialog, type ClinVarSelection } from "./details";
import type { ClinVarData, ClinVarItem } from "./fetch";
import { filterVariants, hasVariantFilters, mergesSpanningCnvs, spansViewport } from "./filters";
import { ClinVarInterpretations } from "./interpretations";
import { layoutClinVarIntervals } from "./intervalLayout";
import { ClinVarIntervals } from "./intervals";
import type { ClinVarConfig, ClinVarDisplay } from "./schema";
import {
  indexClinVarVariants,
  nearestClinVarOverscan,
  partitionClinVarVariants,
} from "./viewportVariants";

type Props = TrackRendererProps<ClinVarConfig, ClinVarData>;
type ItemEvents = (item: ClinVarItem, label: string, focusable: boolean) => FeatureEvents;

const messageHeight = 24;

export function DenseClinVar(props: Props) {
  return <ClinVarTrack {...props} display="dense" />;
}
export function SquishClinVar(props: Props) {
  return <ClinVarTrack {...props} display="squish" />;
}
export function PackedClinVar(props: Props) {
  return <ClinVarTrack {...props} display="pack" />;
}
export function FullClinVar(props: Props) {
  return <ClinVarTrack {...props} display="full" />;
}

function ClinVarTrack(props: Props & { display: ClinVarDisplay }) {
  const { id, width, config, display, data, region, visibleRegion } = props;
  const { url, dataset, filters } = config;
  const [selection, setSelection] = useState<{ url: string; selected?: ClinVarSelection }>({ url });
  if (selection.url !== url) setSelection({ url });
  // A host shows details in its own container, which keeps them while this renderer remounts.
  const featureDetails = useFeatureDetails();

  const events = useFeatureEvents<ClinVarItem, ClinVarConfig>((item) => {
    const selected = selectionFor(item, data);
    if (!selected) return;
    if (featureDetails)
      featureDetails.show(<ClinVarDetailsPane trackId={id} url={url} selection={selected} />);
    else setSelection({ url, selected });
  });

  const index = useMemo(
    () =>
      data.kind === "variants"
        ? indexClinVarVariants(filterVariants(data.records, dataset, filters))
        : undefined,
    [data, dataset, filters],
  );
  const variants = useMemo(
    () =>
      index ? variantViewport(index, config, display, region, visibleRegion, width) : undefined,
    [index, config, display, region, visibleRegion, width],
  );

  const { content, height } = clinVarPlot(props, display, events, variants);
  useTrackHeight(id, height);
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      {content}
      {selection.url === url && selection.selected && (
        <ClinVarDialog
          key={config.submissionUrl}
          selection={selection.selected}
          submissionUrl={config.submissionUrl}
          onClose={() => setSelection({ url })}
        />
      )}
    </g>
  );
}

/** What a selected item's details need. Submissions load with the track's own reader. */
function selectionFor(item: ClinVarItem, data: ClinVarData): ClinVarSelection | undefined {
  if (item.kind !== "interpretation") return { item };
  if (data.kind !== "interpretations") return undefined;
  return { item, loadSubmissions: data.loadSubmissions };
}

function variantViewport(
  index: ReturnType<typeof indexClinVarVariants>,
  config: ClinVarConfig,
  display: ClinVarDisplay,
  region: Props["region"],
  viewport: Props["visibleRegion"],
  width: number,
) {
  const { visible, outside } = partitionClinVarVariants(index, viewport);
  const spanning = mergesSpanningCnvs(config, display)
    ? visible.filter((record) => spansViewport(record, viewport)).length
    : 0;
  const count = visible.length - Math.max(0, spanning - 1);
  const detailLimit = display === "dense" ? 5_000 : 1_000;
  if (count > detailLimit) return { kind: "coverage" as const, source: { records: visible } };

  // Keep the nearest off-screen annotations so a pan can expose them without a new fetch.
  const nearby = nearestClinVarOverscan(index, outside, viewport);
  return {
    kind: "intervals" as const,
    empty: count === 0,
    layout: layoutClinVarIntervals(
      [...visible, ...nearby],
      config,
      display,
      region,
      viewport,
      width,
    ),
  };
}

function clinVarPlot(
  props: Props,
  display: ClinVarDisplay,
  events: ItemEvents,
  variants: ReturnType<typeof variantViewport> | undefined,
) {
  const { data, config, region, visibleRegion, width } = props;
  if (data.kind === "interpretations") {
    return {
      height: bigLollyHeight(config.interpretationHeight, display),
      content: (
        <ClinVarInterpretations
          {...props}
          records={data.records}
          display={display}
          events={events}
        />
      ),
    };
  }
  if (data.kind === "zoom-in" || (data.kind === "coverage" && hasVariantFilters(config))) {
    const message =
      data.kind === "coverage"
        ? "Zoom in to apply filters to individual annotations."
        : data.reason === "window"
          ? "Window too wide. Zoom in to view annotations."
          : "Too many annotations. Zoom in for details.";
    return {
      height: messageHeight,
      content: (
        <TrackLabel anchor="center" overflow="truncate">
          {message}
        </TrackLabel>
      ),
    };
  }
  const source =
    data.kind === "coverage" ? data : variants?.kind === "coverage" ? variants.source : undefined;
  if (source) {
    const message =
      data.kind === "coverage" && data.reason === "window"
        ? "Density graph for windows over 10 Mb. Zoom in for annotations."
        : "Density graph: too many annotations. Zoom in for details.";
    return {
      height: coverageHeight,
      content: (
        <ClinVarCoverage
          source={source}
          viewport={visibleRegion}
          x={createGenomicXScale(region, width)}
          message={message}
        />
      ),
    };
  }

  if (variants?.kind !== "intervals")
    throw new Error("ClinVar variants require an interval layout");
  const { layout, empty } = variants;
  return {
    height: empty
      ? messageHeight
      : trackHeightFromRowCount(layout.visibleRowCount, layout.rowHeight),
    content: (
      <ClinVarIntervals
        layout={layout}
        region={region}
        dataset={config.dataset}
        events={events}
        empty={empty}
      />
    ),
  };
}
