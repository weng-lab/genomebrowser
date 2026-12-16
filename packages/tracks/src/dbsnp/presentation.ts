import { frequencySources } from "./schema";
import type { DbSnpConfig, DbSnpVariant } from "./schema";

// UCSC bigDbSnp colorFromSoTerm in hgTracks/variation.c.
const black = "#000000";
const red = "#ff0000";
const green = "#00ff00";
const blue = "#0000ff";
export const consequenceInfo = new Map<number, { label: string; color: string }>([
  [0, { label: "Not annotated", color: black }],
  [1589, { label: "Frameshift variant", color: red }],
  [865, { label: "Frameshift", color: red }],
  [1582, { label: "Initiator codon variant", color: red }],
  [1587, { label: "Stop gained", color: red }],
  [1578, { label: "Stop lost", color: red }],
  [1574, { label: "Splice acceptor variant", color: red }],
  [1575, { label: "Splice donor variant", color: red }],
  [1820, { label: "In-frame indel", color: red }],
  [1821, { label: "In-frame insertion", color: red }],
  [1822, { label: "In-frame deletion", color: red }],
  [1583, { label: "Missense variant", color: red }],
  [1590, { label: "Terminator codon variant", color: red }],
  [1819, { label: "Synonymous variant", color: green }],
  [1623, { label: "5′ UTR variant", color: blue }],
  [1624, { label: "3′ UTR variant", color: blue }],
  [1619, { label: "Non-coding transcript variant", color: blue }],
  [1580, { label: "Coding sequence variant", color: black }],
  [2, { label: "Genic upstream transcript variant", color: black }],
  [1986, { label: "Upstream transcript variant", color: black }],
  [2152, { label: "Genic downstream transcript variant", color: black }],
  [1987, { label: "Downstream transcript variant", color: black }],
  [1627, { label: "Intron variant", color: black }],
  [1628, { label: "Intergenic variant", color: black }],
]);

export function consequence(id: number) {
  return consequenceInfo.get(id) ?? { label: `SO:${String(id).padStart(7, "0")}`, color: black };
}

export const classLabels: Record<DbSnpVariant["class"], string> = {
  snv: "SNV",
  mnv: "MNV",
  ins: "Insertion",
  del: "Deletion",
  delins: "Deletion–insertion",
  identity: "Identity",
};

export const propertyLabels: Record<string, string> = {
  altIsAmbiguous: "Ambiguous alternate allele",
  classMismatch: "Variant class and allele sizes differ",
  clinvar: "Present in ClinVar",
  clinvarBenign: "ClinVar benign or likely benign",
  clinvarConflicting: "Conflicting ClinVar reports",
  clinvarPathogenic: "ClinVar pathogenic or likely pathogenic",
  clusterError: "Overlaps a variant of the same type and position",
  commonAll: "Common in all reporting sources",
  commonSome: "Common in at least one reporting source",
  diffMajor: "Major allele varies by source",
  freqIncomplete: "Incomplete frequency data",
  freqIsAmbiguous: "Ambiguous frequency allele",
  freqNotMapped: "Frequency allele was not mapped",
  freqNotRefAlt: "Reference is not major in at least one source",
  multiMap: "Multiple genomic mappings",
  otherMapErr: "Another mapping has a coordinate error",
  overlapDiffClass: "Overlaps a variant of another class",
  overlapSameClass: "Overlaps a variant of the same class",
  rareAll: "Rare in all reporting sources or no data",
  rareSome: "Rare in at least one reporting source",
  refIsAmbiguous: "Ambiguous reference allele",
  refIsMinor: "Reference is minor in at least one source",
  refIsRare: "Reference is rare in at least one source",
  refIsSingleton: "Reference frequency is zero in reporting sources",
  refMismatch: "Reference allele mismatches assembly",
  revStrand: "Reverse strand relative to preferred placement",
};

export function allele(value: string) {
  return value || "-";
}

function shortAllele(value: string) {
  return value.length > 10 ? `${value.slice(0, 5)}…(${value.length})` : allele(value);
}

export function frequency(item: DbSnpVariant, source: DbSnpConfig["frequencySource"]) {
  const index = frequencySources.options.indexOf(source);
  const maf = item.minorAlleleFreq[index];
  return maf === undefined
    ? undefined
    : { maf, major: item.majorAllele[index], minor: item.minorAllele[index] };
}

export function formatMaf(maf: number) {
  return Number(maf.toPrecision(6)).toString();
}

export function variantLabel(item: DbSnpVariant, config: DbSnpConfig) {
  const labels = new Set(config.labels);
  const selected =
    labels.has("majorMinor") || labels.has("maf")
      ? frequency(item, config.frequencySource)
      : undefined;
  return [
    labels.has("rs") ? item.name : "",
    labels.has("refAlt") ? [item.ref, ...item.alts].map(shortAllele).join("/") : "",
    labels.has("majorMinor") && selected
      ? [selected.major, selected.minor].map(shortAllele).join("/")
      : "",
    labels.has("maf") && selected ? selected.maf.toFixed(6) : "",
    labels.has("consequence") && item.maxFuncImpact ? consequence(item.maxFuncImpact).label : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function hasFilters(config: DbSnpConfig) {
  return (
    config.minMaf > 0 ||
    config.classes.length > 0 ||
    config.consequences.length > 0 ||
    config.properties.length > 0
  );
}

export function variantPasses(item: DbSnpVariant, config: DbSnpConfig) {
  const selected = config.minMaf === 0 ? undefined : frequency(item, config.frequencySource);
  if (config.minMaf > 0 && (selected === undefined || selected.maf < config.minMaf)) {
    return false;
  }
  if (config.classes.length && !config.classes.includes(item.class)) {
    return false;
  }
  if (config.consequences.length && !config.consequences.includes(item.maxFuncImpact)) {
    return false;
  }
  if (!config.properties.length) {
    return true;
  }
  const notes = new Set(item.ucscNotes);
  return config.properties.some((property) =>
    property === "multiallelic" ? item.altCount > 1 : notes.has(property),
  );
}
