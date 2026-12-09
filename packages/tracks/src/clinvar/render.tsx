import { useState } from "react";
import {
  TrackLabel,
  useInteraction,
  useTooltip,
  type TrackRendererProps,
} from "@weng-lab/genomebrowser";
import { bigLollyHeight } from "../shared/bigLollyLayout";
import { createGenomicXScale } from "../shared/coordinates";
import type { FeatureEvents } from "../shared/featureEvents";
import { trackHeightFromRowCount, useTrackHeight } from "../shared/layout/rowLayout";
import { ClinVarCoverage, coverageHeight } from "./coverage";
import { ClinVarDialog } from "./details";
import type { ClinVarData, ClinVarItem } from "./fetch";
import {
  filterVariants,
  hasVariantFilters,
  mergesSpanningCnvs,
  overlapsClinVar,
  spansViewport,
} from "./filters";
import { ClinVarInterpretations } from "./interpretations";
import { layoutClinVarIntervals } from "./intervalLayout";
import { ClinVarIntervals } from "./intervals";
import type { ClinVarConfig, ClinVarDisplay } from "./schema";

type Props = TrackRendererProps<ClinVarConfig, ClinVarData>;
type ItemEvents = (item: ClinVarItem, label: string, focusable: boolean) => FeatureEvents;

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
  const { id, width, config, display } = props;
  const interaction = useInteraction<ClinVarItem>();
  const tooltip = useTooltip<ClinVarItem, ClinVarConfig>();
  const [selected, setSelected] = useState<{ url: string; item: ClinVarItem }>();

  const events: ItemEvents = (item, label, focusable) => {
    const activate = () => {
      tooltip.hide();
      if (interaction?.onClick) interaction.onClick(item);
      else setSelected({ url: config.url, item });
    };
    return {
      role: focusable ? "button" : undefined,
      "aria-label": focusable ? label : undefined,
      tabIndex: focusable ? 0 : undefined,
      style: { cursor: "pointer" },
      onClick: activate,
      onKeyDown: focusable
        ? (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            activate();
          }
        : undefined,
      onMouseEnter: (event) => {
        interaction?.onHover?.(item);
        tooltip.show(item, event);
      },
      onMouseLeave: () => {
        interaction?.onLeave?.(item);
        tooltip.hide();
      },
    };
  };

  const { content, height } = clinVarPlot(props, display, events);
  useTrackHeight(id, height);
  return (
    <g>
      <rect width={width} height={height} fill="transparent" pointerEvents="none" />
      {content}
      {selected?.url === config.url && (
        <ClinVarDialog
          key={config.submissionUrl}
          item={selected.item}
          submissionUrl={config.submissionUrl}
          onClose={() => setSelected(undefined)}
        />
      )}
    </g>
  );
}

function clinVarPlot(props: Props, display: ClinVarDisplay, events: ItemEvents) {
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
  if (data.kind === "zoom-in") {
    return {
      height: 24,
      content: (
        <TrackLabel anchor="center" overflow="truncate">
          {data.reason === "window"
            ? "Window too wide. Zoom in to view annotations."
            : "Too many annotations. Zoom in for details."}
        </TrackLabel>
      ),
    };
  }

  const x = createGenomicXScale(region, width);
  if (data.kind === "coverage") {
    if (hasVariantFilters(config)) {
      return {
        height: 24,
        content: (
          <TrackLabel anchor="center" overflow="truncate">
            Zoom in to apply filters to individual annotations.
          </TrackLabel>
        ),
      };
    }
    const message =
      data.reason === "window"
        ? "Density graph for windows over 10 Mb. Zoom in for annotations."
        : "Density graph: too many annotations. Zoom in for details.";
    return {
      height: coverageHeight,
      content: <ClinVarCoverage source={data} viewport={visibleRegion} x={x} message={message} />,
    };
  }

  const records = filterVariants(data.records, config);
  const visible = records.filter((record) => overlapsClinVar(record, visibleRegion));
  const spanning = mergesSpanningCnvs(config, display)
    ? visible.filter((record) => spansViewport(record, visibleRegion)).length
    : 0;
  const count = visible.length - Math.max(0, spanning - 1);
  const detailLimit = display === "dense" ? 5_000 : 1_000;
  if (count > detailLimit) {
    return {
      height: coverageHeight,
      content: (
        <ClinVarCoverage
          source={{ records: visible }}
          viewport={visibleRegion}
          x={x}
          message="Density graph: too many annotations. Zoom in for details."
        />
      ),
    };
  }

  // Prioritize the edges that can enter view during a pan and keep packing work bounded.
  const outside = records.filter((record) => !overlapsClinVar(record, visibleRegion));
  const nearby =
    outside.length <= 1_000
      ? outside
      : outside
          .toSorted((a, b) => distance(a, visibleRegion) - distance(b, visibleRegion))
          .slice(0, 1_000);
  const layout = layoutClinVarIntervals(
    [...visible, ...nearby],
    config,
    display,
    region,
    visibleRegion,
    width,
  );
  return {
    height: trackHeightFromRowCount(layout.visibleRowCount, layout.rowHeight),
    content: (
      <ClinVarIntervals
        layout={layout}
        region={region}
        dataset={config.dataset}
        events={events}
        empty={count === 0}
      />
    ),
  };
}

function distance(
  record: { start: number; end: number },
  viewport: { start: number; end: number },
) {
  return Math.max(viewport.start - record.end, record.start - viewport.end, 0);
}
