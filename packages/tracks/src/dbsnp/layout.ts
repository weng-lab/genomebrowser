import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { packViewportRows } from "../shared/layout/viewportRows";
import { intersectsVisibleRegion } from "../shared/viewport";
import { consequence, variantLabel, variantPasses } from "./presentation";
import type { DbSnpConfig, DbSnpDisplay, DbSnpVariant } from "./schema";

type Glyph = { start: number; end: number; height: number; opacity?: number };
type FeatureLabel = { text: string; x: number; width: number };
type Feature = {
  item: DbSnpVariant;
  key: string;
  start: number;
  end: number;
  visible: boolean;
  glyphs: Glyph[];
  label?: FeatureLabel;
};

export function variantGlyphs(item: DbSnpVariant, x: (base: number) => number): Glyph[] {
  // Minimum width is a rendering concern. The interval and insertion boundary remain unchanged.
  const span = (start: number, end: number, height = 1, opacity?: number): Glyph => ({
    start: x(start),
    end: Math.max(x(start) + 1, x(end)),
    height,
    opacity,
  });
  if (item.start === item.end) return [span(item.start, item.end)];

  const tallStart = item.start + item.shiftBases;
  if (item.shiftBases > 0 && x(item.end) - x(item.start) > 1) {
    const lengths = item.alts.map((allele) => allele.length);
    const min = Math.min(item.ref.length, ...lengths);
    const max = Math.max(item.ref.length, ...lengths);
    const both = min < item.ref.length && max > item.ref.length;
    const glyphs = both
      ? [span(Math.max(item.start, item.end - (item.ref.length - min)), item.end, 1, 0.45)]
      : [];
    glyphs.push(span(item.start, tallStart, 0.5), span(tallStart, item.end));
    return glyphs;
  }

  // UCSC shows linked substitutions as separate blocks across unchanged bases.
  if (
    item.class === "mnv" &&
    item.ref.length === item.end - item.start &&
    item.ref.length > 2 &&
    item.alts.length > 0 &&
    item.alts.every((allele) => allele.length === item.ref.length)
  ) {
    const blocks: Glyph[] = [];
    for (let i = 0; i < item.ref.length; i++) {
      if (item.alts.some((allele) => allele[i] !== item.ref[i])) {
        blocks.push(span(item.start + i, item.start + i + 1));
      }
    }
    if (blocks.length > 0 && blocks.length < item.ref.length) {
      return [span(item.start, item.end, 0), ...blocks];
    }
  }

  return [span(item.start, item.end)];
}

export function layoutVariants(
  items: readonly DbSnpVariant[],
  config: DbSnpConfig,
  display: DbSnpDisplay,
  region: GenomicRegion,
  visibleRegion: GenomicRegion,
  width: number,
  fontSize: number,
) {
  const x = createGenomicXScale(region, width);
  const visibleStart = x(visibleRegion.start);
  const gap = 4;
  const occurrences = new Map<string, number>();
  const features = items
    .filter((item) => intersects(item, region) && variantPasses(item, config))
    .map((item): Feature => {
      const start = x(item.start);
      const end = Math.max(start + 1, x(item.end));
      const visible = intersects(item, visibleRegion);
      const text =
        visible && (display === "pack" || display === "full") && fontSize >= 7
          ? variantLabel(item, config)
          : "";
      const labelWidth = Math.ceil(text.length * fontSize * 0.65);
      const label =
        text && start - gap - labelWidth >= visibleStart
          ? { text, x: start - gap, width: labelWidth }
          : undefined;
      const identity = `${item.chromosome}:${item.start}:${item.end}:${item.name}:${item._dataOffset}`;
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      return {
        item,
        key: `${identity}:${occurrence}`,
        start,
        end,
        visible,
        glyphs: variantGlyphs(item, x),
        label,
      };
    });

  if (display === "dense") {
    // UCSC paints stronger consequence colors over weaker colors.
    const priority = ["#000000", "#0000ff", "#00ff00", "#ff0000"];
    const rank = (feature: Feature) =>
      priority.indexOf(consequence(feature.item.maxFuncImpact).color);
    return {
      rows: [features.sort((a, b) => rank(a) - rank(b) || a.item.name.localeCompare(b.item.name))],
      visibleRowCount: 1,
      omitted: 0,
    };
  }

  if (display === "full") {
    const visible = features.filter((feature) => feature.visible);
    const shown = visible.slice(0, config.maxRows);
    const overscan = features
      .filter((feature) => !feature.visible)
      .slice(0, config.maxRows - shown.length);
    return {
      rows: [...shown, ...overscan].map((feature) => [feature]),
      visibleRowCount: shown.length,
      omitted: visible.length - shown.length,
    };
  }

  const packed = packViewportRows(
    features,
    ({ start, end, label }) => ({ start: label ? label.x - label.width : start, end }),
    (feature) => feature.visible,
    { gap },
  );
  return {
    rows: packed.rows.slice(0, config.maxRows),
    visibleRowCount: Math.min(packed.visibleRowCount, config.maxRows),
    omitted: packed.rows
      .slice(config.maxRows)
      .flat()
      .filter((feature) => feature.visible).length,
  };
}

function intersects(item: DbSnpVariant, region: GenomicRegion) {
  if (item.start === item.end) {
    return (
      item.chromosome === region.chromosome &&
      item.start >= region.start &&
      item.start <= region.end
    );
  }
  return intersectsVisibleRegion(item, region);
}
