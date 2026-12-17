import type { DgvConfig, DgvVariant, DgvVariantCategory, DgvVariantRecord } from "./schema";

export function variantId(item: DgvVariant) {
  return item.kind === "gold" ? item.dgvID || item.name : item.name;
}

export function variantType(item: DgvVariant) {
  return item.kind === "gold"
    ? [item.variant_type, item.variant_sub_type].filter(Boolean).join(" · ")
    : item.varType;
}

export function variantCategory(item: DgvVariantRecord): DgvVariantCategory {
  const type = (item.kind === "gold" ? item.variant_sub_type : item.varType).toLowerCase();
  if (/inversion/.test(type)) return "inversion";
  if (/gain/.test(type) && /loss/.test(type)) return "mixed";
  if (/gain|duplication|insertion|amplification/.test(type)) return "gain";
  if (/loss|deletion/.test(type)) return "loss";
  if (item.kind === "standard" && (item.observedGains ?? 0) > 0 && (item.observedLosses ?? 0) > 0) {
    return "mixed";
  }
  return "other";
}

export function variantColor(item: DgvVariant, mode: DgvConfig["colorMode"], color: string) {
  if (mode === "track") return color;
  return item.kind === "gold" ? item.reserved : item.itemRgb;
}
