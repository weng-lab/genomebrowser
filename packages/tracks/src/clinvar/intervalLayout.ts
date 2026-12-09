import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { createGenomicXScale } from "../shared/coordinates";
import { packViewportRows } from "../shared/layout/viewportRows";
import type { ClinVarItem, ClinVarVariant } from "./fetch";
import { mergesSpanningCnvs, overlapsClinVar, spansViewport } from "./filters";
import type { ClinVarConfig, ClinVarDisplay } from "./schema";

type Variant = Extract<ClinVarItem, { kind: "variant" | "merged" }>;
type Glyph = {
  item: Variant;
  start: number;
  end: number;
  color: string;
  visible: boolean;
  label?: { text: string; x: number; width: number; anchor: "start" | "end"; fill?: string };
};
const labelGap = 4;

export function layoutClinVarIntervals(
  records: ClinVarVariant[],
  config: ClinVarConfig,
  display: ClinVarDisplay,
  region: GenomicRegion,
  viewport: GenomicRegion,
  width: number,
) {
  const x = createGenomicXScale(region, width);
  const rowHeight = Math.max(
    1,
    config.rowHeight * (display === "dense" ? 0.8 : display === "squish" ? 0.55 : 1),
  );
  const fontSize = Math.min(11, rowHeight * 0.8);
  const source = mergeSpanning(records, config, display, viewport);
  const viewLeft = x(viewport.start);
  const viewRight = x(viewport.end);
  const glyphs = source.flatMap(({ item, color }): Glyph[] => {
    if (!overlapsClinVar(item, region)) return [];
    const visible = overlapsClinVar(item, viewport);
    const start =
      item.start === viewport.end && item.start === item.end
        ? Math.max(0, viewRight - 1)
        : Math.min(width - 1, x(Math.max(region.start, item.start)));
    const end = Math.max(start + 1, x(Math.min(region.end, item.end)));
    const glyph: Glyph = { item, color, start, end, visible };
    if (
      visible &&
      config.showLabels &&
      (display === "pack" || display === "full") &&
      fontSize >= 7
    ) {
      const text = variantLabel(item, config.dataset);
      if (item.kind === "merged") {
        const labelWidth = text.length * fontSize * 0.65;
        if (viewRight - viewLeft >= labelWidth + 2 * labelGap) {
          const [r, g, b] = channels(color);
          const fill = 299 * r + 587 * g + 114 * b > 150_000 ? "black" : "white";
          glyph.label = { text, x: viewLeft + labelGap, width: labelWidth, anchor: "start", fill };
        }
      } else {
        glyph.label = placeLabel(text, fontSize, start, end, viewLeft, viewRight);
      }
    }
    return [glyph];
  });

  if (display === "dense") return { rows: [glyphs], visibleRowCount: 1, rowHeight, fontSize, x };
  if (display === "full") {
    const shown = glyphs.filter((glyph) => glyph.visible);
    const outside = glyphs.filter((glyph) => !glyph.visible);
    return {
      rows: [...shown, ...outside].map((glyph) => [glyph]),
      visibleRowCount: shown.length,
      rowHeight,
      fontSize,
      x,
    };
  }

  const packed = packViewportRows(
    glyphs,
    ({ start, end, label }) => ({
      start: label?.anchor === "end" ? label.x - label.width : start,
      end: label?.anchor === "start" ? Math.max(end, label.x + label.width) : end,
    }),
    (glyph) => glyph.visible,
    { gap: labelGap },
  );
  return { ...packed, rowHeight, fontSize, x };
}

export function variantLabel(item: Variant, dataset: ClinVarConfig["dataset"]) {
  if (item.kind === "merged") return `Merged ${item.variants.length} items`;
  return dataset === "clinvarMain" ? item._label || item.name : item.name;
}

function placeLabel(
  text: string,
  fontSize: number,
  start: number,
  end: number,
  left: number,
  right: number,
): Glyph["label"] {
  const width = text.length * fontSize * 0.65;
  if (start - labelGap - width >= left) return { text, x: start - labelGap, width, anchor: "end" };
  if (end + labelGap + width <= right) return { text, x: end + labelGap, width, anchor: "start" };
}

function mergeSpanning(
  records: ClinVarVariant[],
  config: ClinVarConfig,
  display: ClinVarDisplay,
  viewport: GenomicRegion,
) {
  const spanning = mergesSpanningCnvs(config, display)
    ? records.filter((item) => spansViewport(item, viewport))
    : [];
  const merged = new Set(spanning.length > 1 ? spanning : []);
  const output: { item: Variant; color: string }[] = records
    .filter((item) => !merged.has(item))
    .map((item) => ({ item: { ...item, kind: "variant" }, color: item.reserved }));
  if (merged.size > 0) {
    const first = spanning[0];
    const rgb = channels(first.reserved);
    let start = first.start;
    let end = first.end;
    spanning.slice(1).forEach((item, index) => {
      start = Math.min(start, item.start);
      end = Math.max(end, item.end);
      channels(item.reserved).forEach((channel, i) => {
        // The UCSC renderer uses integer channel differences and an integer divisor.
        rgb[i] += Math.trunc((channel - rgb[i]) / (index + 2));
      });
    });
    output.unshift({
      item: { kind: "merged", chromosome: viewport.chromosome, start, end, variants: spanning },
      color: `rgb(${rgb.join(",")})`,
    });
  }
  return output;
}

function channels(color: string) {
  return color.slice(4, -1).split(",").map(Number);
}
