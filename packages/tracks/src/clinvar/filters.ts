import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { intersectsVisibleRegion } from "../shared/viewport";
import type { ClinVarVariant } from "./fetch";
import { variantLengthLimits } from "./schema";
import type { ClinVarConfig, ClinVarDisplay } from "./schema";

export function overlapsClinVar(
  item: { chromosome: string; start: number; end: number },
  region: GenomicRegion,
) {
  if (item.start === item.end) {
    return (
      item.chromosome === region.chromosome &&
      item.start >= region.start &&
      item.start <= region.end
    );
  }
  return intersectsVisibleRegion(item, region);
}

export function hasVariantFilters(config: ClinVarConfig) {
  const { significance, origin, variantType, consequence, minLength, maxLength } = config.filters;
  const limits = variantLengthLimits(config.dataset);
  return (
    significance.length > 0 ||
    origin.length > 0 ||
    variantType.length > 0 ||
    (config.dataset === "clinvarMain" && consequence.length > 0) ||
    (minLength ?? limits.min) > limits.min ||
    (maxLength ?? limits.max) < limits.max
  );
}

export function filterVariants(
  records: ClinVarVariant[],
  dataset: ClinVarConfig["dataset"],
  filters: ClinVarConfig["filters"],
) {
  const { significance, origin, variantType, consequence, minLength, maxLength } = filters;
  const limits = variantLengthLimits(dataset);
  const selectedConsequences = new Set(consequence);
  const min = Math.max(minLength ?? limits.min, limits.min);
  const max = Math.min(maxLength ?? limits.max, limits.max);
  return records.filter((row) => {
    // Current CNV BigBeds emit VUS, while the UCSC CNV menu and older releases use UC.
    const code = dataset === "clinvarCnv" && row._clinSignCode === "VUS" ? "UC" : row._clinSignCode;
    return (
      row._varLen >= min &&
      row._varLen <= max &&
      includes(significance, code) &&
      includes(origin, row._originCode) &&
      includes(variantType, row._allTypeCode) &&
      (dataset === "clinvarCnv" ||
        selectedConsequences.size === 0 ||
        matchesConsequence(row.molConseq, selectedConsequences))
    );
  });
}

export function mergesSpanningCnvs(config: ClinVarConfig, display: ClinVarDisplay) {
  return config.dataset === "clinvarCnv" && config.mergeSpannedItems && display !== "dense";
}

export function spansViewport(item: ClinVarVariant, viewport: GenomicRegion) {
  return (
    item.chromosome === viewport.chromosome &&
    item.start < viewport.start &&
    item.end > viewport.end
  );
}

function matchesConsequence(value: string, selected: ReadonlySet<string>) {
  const terms = value
    .split(",")
    .map((term) => term.trim())
    .filter(Boolean);
  return terms.length === 0 ? selected.has("") : terms.some((term) => selected.has(term));
}

function includes(allowed: readonly string[], value: string) {
  return allowed.length === 0 || allowed.includes(value);
}
