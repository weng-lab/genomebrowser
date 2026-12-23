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
export const defaultPliRange = { min: 0, max: 1 };
export const defaultZScoreRange = { min: -20, max: 11 };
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
  const labels =
    item.kind === "variant"
      ? selectedLabels(variantLabels, config.variantLabels, {
          rsId: item.rsId,
          displayName: featureName(item),
        })
      : selectedLabels(transcriptLabels, config.transcriptLabels, {
          transcript: item.name,
          gene: item.geneName,
        });
  return labels.length ? [labels.join("/")] : [];
}

function selectedLabels<Key extends string>(
  order: readonly Key[],
  selected: readonly Key[],
  values: Record<Key, string | undefined>,
) {
  const labels = new Set<string>();
  const selectedKeys = new Set(selected);
  for (const key of order) {
    const value = values[key];
    if (selectedKeys.has(key) && value) labels.add(value);
  }
  return [...labels];
}

type Bounds = { min?: number; max?: number };

function inRange(value: number | undefined, bounds: Bounds | undefined) {
  if (!bounds || (bounds.min === undefined && bounds.max === undefined)) return true;
  return (
    value !== undefined && value >= (bounds.min ?? -Infinity) && value <= (bounds.max ?? Infinity)
  );
}

function matchesDefaults(selection: ReadonlySet<string>, defaults: readonly string[]) {
  return selection.size === defaults.length && defaults.every((value) => selection.has(value));
}

function hasBounds(range: Bounds | undefined): range is Bounds {
  return range?.min !== undefined || range?.max !== undefined;
}

function variantFilter(config: GnomadConfig) {
  const selectedAnnotations = new Set<string>(config.annotations ?? defaultAnnotations);
  const selectedFlags = new Set<string>(config.qualityFlags ?? defaultQualityFlags);
  const selectedConsequences = new Set<string>(config.consequences);
  const anyAnnotation = annotations.every((annotation) => selectedAnnotations.has(annotation));
  const anyFlag = qualityFlags.every((flag) => selectedFlags.has(flag));
  const customCriteria = selectedConsequences.size > 0 || config.minimumFrequency > 0;
  return {
    active: !anyAnnotation || !anyFlag || customCriteria,
    requiresDetail:
      (!anyAnnotation && !matchesDefaults(selectedAnnotations, defaultAnnotations)) ||
      (!anyFlag && !matchesDefaults(selectedFlags, defaultQualityFlags)) ||
      customCriteria,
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
  const ranges: [Bounds | undefined, Bounds?][] =
    config.dataset === "gnomadCopyNumberVariants"
      ? [[config.siteFrequency], [config.sampleCount]]
      : config.dataset === "pliByTranscriptV4_1_1"
        ? [[config.loeuf], [config.pli, defaultPliRange]]
        : [[config.zScore, defaultZScoreRange]];
  const cnvTypeFiltered = config.dataset === "gnomadCopyNumberVariants" && config.cnvType !== "all";

  return {
    active: variant?.active ?? (cnvTypeFiltered || ranges.some(([range]) => hasBounds(range))),
    requiresDetail:
      variant?.requiresDetail ??
      (cnvTypeFiltered ||
        ranges.some(
          ([range, defaults]) =>
            hasBounds(range) && (range.min !== defaults?.min || range.max !== defaults?.max),
        )),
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
  return `${gnomad}/variant/${chromosome === "MT" ? "M" : chromosome}-${item._startPos}-${item.ref}-${item.alt}?dataset=gnomad_r4`;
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
