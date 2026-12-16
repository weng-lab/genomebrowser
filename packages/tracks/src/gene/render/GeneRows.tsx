import type { TrackRendererProps } from "@weng-lab/genomebrowser";
import { useMemo } from "react";
import { useFeatureEvents } from "../../shared/featureEvents";
import { createGenomicXScale } from "../../shared/coordinates";
import {
  indexRows,
  labeledBounds,
  packViewportRows,
  placeIntervalLabel,
  useRowLayout,
} from "../../shared/layout";
import { intersectsVisibleRegion } from "../../shared/viewport";
import type { GeneInteractionTarget } from "../interactions";
import type { GeneData, GeneFeature } from "../types";
import type { GeneConfig } from "../schema";
import { findTranscriptTagColor } from "./features";
import { GeneLabel } from "./GeneLabel";
import { GenePartHitTargets } from "./GenePartHitTargets";
import { GeneGlyph } from "./glyph/GeneGlyph";
import { prepareGeneTranscriptGlyph, prepareMergedGeneGlyph } from "./glyph/preparation";

const maximumLabelFontSize = 10;

/** Packs features into rows and draws each one with its glyph, label, and hit targets. */
export function GeneRows({
  id,
  config,
  color,
  visibleRegion,
  region,
  width,
  features,
}: TrackRendererProps<GeneConfig, GeneData> & { features: readonly GeneFeature[] }) {
  // Glyphs, labels, and hit targets depend only on the data region and width, which
  // stay the same when a pan moves the visible region inside the loaded data. Keeping
  // their props stable lets the memoized children skip those renders.
  const x = useMemo(() => createGenomicXScale(region, width), [region, width]);
  const preparedFeatures = useMemo(
    () =>
      features.map((feature) => ({
        feature,
        prepared:
          feature.kind === "transcript"
            ? prepareGeneTranscriptGlyph(feature)
            : prepareMergedGeneGlyph(feature),
      })),
    [features],
  );
  const labelFontSize = Math.min(maximumLabelFontSize, config.rowHeight);
  const items = useMemo(
    () =>
      preparedFeatures
        .filter(({ feature }) => intersectsVisibleRegion(feature, region))
        .map(({ feature, prepared }) => {
          const start = x(feature.start);
          const end = x(feature.end);
          const label = placeIntervalLabel(
            featureLabel(feature),
            labelFontSize,
            { start, end },
            { start: 0, end: width },
            { prefer: "right", gap: 5, averageCharacterWidth: 0.6 },
          );
          return { feature, label, prepared, start, end };
        }),
    [labelFontSize, preparedFeatures, region, width, x],
  );
  const packed = packViewportRows(
    items,
    labeledBounds,
    (item) => intersectsVisibleRegion(item.feature, visibleRegion),
    { gap: 4 },
  );
  const { rowHeight, trackHeight } = useRowLayout(id, packed.visibleRowCount, config);
  const rowIndexes = indexRows(packed.rows);
  const events = useFeatureEvents<GeneInteractionTarget, GeneConfig>();

  return (
    <g>
      <rect width={width} height={trackHeight} fill="transparent" pointerEvents="none" />
      {/* Render in data order and place rows by transform: re-packing rows after a pan
          then only moves groups, without remounting or reordering them. Rows never
          overlap, so the drawing order between them doesn't matter. */}
      {items.map((item) => {
        const rowIndex = rowIndexes.get(item);
        if (rowIndex === undefined) {
          return null;
        }
        const { feature, label, prepared, start: featureStart, end: featureEnd } = item;
        const start = Math.max(0, featureStart);
        const end = Math.min(width, featureEnd);
        const rowTop = rowIndex * rowHeight;
        const featureColor = highlighted(feature, config.geneName)
          ? config.highlightColor
          : feature.kind === "transcript"
            ? (findTranscriptTagColor(feature, config.tagColors) ?? color)
            : color;
        const featureTarget: GeneInteractionTarget =
          feature.kind === "transcript"
            ? { kind: "transcript", feature }
            : { kind: "gene", feature };
        const key = `${feature.kind}-${feature.chromosome}-${feature.start}-${feature.end}-${feature.kind === "gene" ? feature.geneId : feature.transcriptId}`;

        return (
          // Rows move by transform, so a re-packed row doesn't change its children's props.
          <g key={key} transform={rowTop ? `translate(0,${rowTop})` : undefined}>
            <rect
              {...(feature.kind === "transcript"
                ? { "data-transcript-hit-target": "" }
                : { "data-gene-hit-target": "" })}
              x={start}
              y={0}
              width={Math.max(2, end - start)}
              height={rowHeight}
              fill="transparent"
              pointerEvents="all"
              {...events(featureTarget)}
            />
            <GeneGlyph
              geometry={prepared.geometry}
              strand={feature.strand}
              x={x}
              width={width}
              rowTop={0}
              rowHeight={rowHeight}
              color={featureColor}
            />
            <GeneLabel
              label={label}
              color={featureColor}
              fontSize={labelFontSize}
              rowTop={0}
              rowHeight={rowHeight}
            />
            <GenePartHitTargets
              prepared={prepared}
              x={x}
              width={width}
              rowTop={0}
              rowHeight={rowHeight}
              events={events}
            />
          </g>
        );
      })}
    </g>
  );
}

function featureLabel(feature: GeneFeature): string {
  return feature.kind === "gene" ? feature.geneName : feature.transcriptName;
}

function highlighted(feature: GeneFeature, query: string | undefined): boolean {
  const normalizedQuery = query?.trim().toLowerCase();
  if (!normalizedQuery) {
    return false;
  }
  return (
    feature.geneName.toLowerCase().includes(normalizedQuery) ||
    feature.geneId.toLowerCase().includes(normalizedQuery)
  );
}
