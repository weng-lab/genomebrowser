import {
  annotations,
  isVariantDataset,
  qualityFlags,
  transcriptLabels,
  variantLabels,
  type GnomadConfig,
  type GnomadItem,
  type Variant,
} from "./schema";

export const defaultAnnotations: NonNullable<GnomadConfig["annotations"]> = [
  "pLoF",
  "missense",
  "synonymous",
];
export const defaultQualityFlags: NonNullable<GnomadConfig["qualityFlags"]> = ["PASS"];
const displayOrder = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 6 });
const gnomad = "https://gnomad.broadinstitute.org";

export function itemColor(item: GnomadItem) {
  return item.kind === "variant" ? item.reserved : item.itemRgb;
}

export function variantShape(item: Variant) {
  if (!item.ref || !item.alt) return "Substitution";
  if (item.ref.length < item.alt.length) return "Insertion";
  if (item.ref.length > item.alt.length) return "Deletion";
  return item.ref.length === 1 ? "SNV" : "Substitution";
}

export function featureName(item: GnomadItem) {
  if (item.kind !== "variant") return item.name;
  return (
    item._displayName ??
    item.rsId ??
    [item.chromosome, item._startPos, item.ref, item.alt].join("-")
  );
}

export function featureLabels(item: GnomadItem, config: GnomadConfig) {
  if (item.kind === "cnv") return [item.name];
  if (item.kind === "variant") {
    const values = { rsId: item.rsId, displayName: featureName(item) };
    const selected = new Set(config.variantLabels);
    return [
      variantLabels
        .filter((key) => selected.has(key))
        .map((key) => values[key])
        .filter(Boolean)
        .join("/"),
    ];
  }
  const values = { transcript: item.name, gene: item.geneName };
  const selected = new Set(config.transcriptLabels);
  return [
    transcriptLabels
      .filter((key) => selected.has(key))
      .map((key) => values[key])
      .filter(Boolean)
      .join("/"),
  ];
}

type Bounds = { min?: number; max?: number };

function inRange(value: number | undefined, bounds: Bounds | undefined) {
  if (!bounds || (bounds.min === undefined && bounds.max === undefined)) return true;
  return (
    value !== undefined && value >= (bounds.min ?? -Infinity) && value <= (bounds.max ?? Infinity)
  );
}

function variantFilter(config: GnomadConfig) {
  const selectedAnnotations = new Set<string>(config.annotations ?? defaultAnnotations);
  const selectedFlags = new Set<string>(config.qualityFlags ?? defaultQualityFlags);
  const selectedConsequences = new Set<string>(config.consequences);
  const anyAnnotation = annotations.every((annotation) => selectedAnnotations.has(annotation));
  const anyFlag = qualityFlags.every((flag) => selectedFlags.has(flag));
  return {
    active:
      !anyAnnotation || !anyFlag || selectedConsequences.size > 0 || config.minimumFrequency > 0,
    passes: (item: Variant) =>
      (anyAnnotation || (item.annot !== undefined && selectedAnnotations.has(item.annot))) &&
      (anyFlag ||
        (item.FILTER.length > 0 && item.FILTER.every((flag) => selectedFlags.has(flag)))) &&
      (selectedConsequences.size === 0 ||
        item.variation_type.some((value) => selectedConsequences.has(value))) &&
      (config.minimumFrequency === 0 ||
        (item.AF !== undefined && item.AF >= config.minimumFrequency)),
  };
}

export function filterGnomad(config: GnomadConfig) {
  const variant = isVariantDataset(config.dataset) ? variantFilter(config) : undefined;
  const ranges =
    config.dataset === "gnomadCopyNumberVariants"
      ? [config.siteFrequency, config.sampleCount]
      : config.dataset === "pliByTranscriptV4_1_1"
        ? [config.loeuf, config.pli]
        : [config.zScore];
  const active =
    variant?.active ??
    ((config.dataset === "gnomadCopyNumberVariants" && config.cnvType !== "all") ||
      ranges.some((range) => range?.min !== undefined || range?.max !== undefined));

  return {
    active,
    passes(item: GnomadItem) {
      switch (item.kind) {
        case "variant":
          return variant?.passes(item) ?? false;
        case "cnv":
          return (
            (config.cnvType === "all" || item.svtype === config.cnvType) &&
            inRange(item.sf, config.siteFrequency) &&
            inRange(item.sc, config.sampleCount)
          );
        case "lof":
          return inRange(item._loeuf, config.loeuf) && inRange(item._pli, config.pli);
        case "missense":
          return inRange(item._zscore, config.zScore);
      }
    },
  };
}

export function formatFrequency(value: number | undefined) {
  if (value === undefined) return undefined;
  return value !== 0 && value < 0.0001 ? value.toExponential(4) : displayOrder.format(value);
}

export function variantLink(item: Variant) {
  const chromosome = item.chromosome.replace(/^chr/, "");
  if (
    !/^(?:[1-9]|1\d|2[0-2]|X|Y|M|MT)$/.test(chromosome) ||
    item._startPos < 1 ||
    !item.ref ||
    !item.alt ||
    !/^[ACGTN]+$/i.test(item.ref) ||
    !/^[ACGTN]+$/i.test(item.alt)
  )
    return;
  return `${gnomad}/variant/${chromosome === "M" ? "MT" : chromosome}-${item._startPos}-${item.ref}-${item.alt}?dataset=gnomad_r4`;
}

export function transcriptLink(id: string) {
  if (/^ENST\d+(?:\.\d+)?$/.test(id)) {
    return `${gnomad}/transcript/${id.split(".")[0]}?dataset=gnomad_r4`;
  }
  if (/^[NX][MR]_\d+(?:\.\d+)?$/.test(id)) return `https://www.ncbi.nlm.nih.gov/nuccore/${id}`;
}

export function cnvLink(id: string) {
  return /^[a-z0-9._-]+__(?:DEL|DUP)$/i.test(id)
    ? `${gnomad}/variant/${id}?dataset=gnomad_cnv_r4`
    : undefined;
}
