import { formatGenomicInterval } from "../shared/tooltips";
import type { UcscAnnotation } from "./schema";

const integer = new Intl.NumberFormat("en-US");
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function annotationLabel(item: UcscAnnotation) {
  switch (item.dataset) {
    case "simpleRepeat":
      return item.sequence.length > 16
        ? `${item.sequence.slice(0, 13)}…`
        : item.sequence || item.name;
    case "gap":
      return item.type.replaceAll("_", " ");
    case "genomicSuperDups":
      return formatGenomicInterval(item.otherStart, item.otherEnd, item.otherChrom);
  }
}

export function duplicationShade(item: Extract<UcscAnnotation, { dataset: "genomicSuperDups" }>) {
  return item.verdict === "BAD" ? 2 : item.fracMatch;
}

export function annotationColor(item: UcscAnnotation, color: string) {
  if (item.dataset !== "genomicSuperDups") return color;
  const identity = duplicationShade(item);
  if (identity > 1) return "#ff3333";
  if (identity > 0.99) return "#e68200";
  if (identity > 0.98) return "#d2c800";
  const gray = Math.round(210 - 100 * Math.max(0, (identity - 0.9) / 0.08));
  return `rgb(${gray}, ${gray}, ${gray})`;
}

type Row = { label: string; value: string };

const row = (label: string, value: string | number): Row => ({
  label,
  value: typeof value === "number" ? integer.format(value) : value,
});

export function annotationSummary(item: UcscAnnotation): Row[] {
  const locus = row("Location", formatGenomicInterval(item.start, item.end, item.chromosome));
  switch (item.dataset) {
    case "simpleRepeat":
      return [
        locus,
        row("Repeat period", `${integer.format(item.period)} bp`),
        row("Estimated copies", item.copyNum),
        row("Matches", `${item.perMatch}%`),
      ];
    case "gap":
      return [
        locus,
        row("Gap type", annotationLabel(item)),
        row("Length", `${integer.format(item.size)} bp`),
        row("Bridged", item.bridge),
      ];
    case "genomicSuperDups":
      return [
        locus,
        row("Partner", annotationLabel(item)),
        row("Orientation", item.strand),
        row("Sequence identity", percent.format(item.fracMatch)),
      ];
  }
}

export function annotationDetails(item: UcscAnnotation): Row[] {
  const summary = annotationSummary(item);
  switch (item.dataset) {
    case "simpleRepeat":
      return [
        ...summary,
        row("Insertions and deletions", `${item.perIndel}%`),
        row("TRF score", item.score),
        row("Consensus length", `${integer.format(item.consensusSize)} bp`),
        row("Consensus sequence", item.sequence),
      ];
    case "gap":
      return [...summary, row("AGP component", item.ix), row("AGP gap code", item.n)];
    case "genomicSuperDups":
      return [
        ...summary,
        row("Identity including gaps", percent.format(item.fracMatchIndel)),
        row("Alignment length", `${integer.format(item.alignL)} bp`),
        row("Matched bases", item.matchB),
        row("Mismatched bases", item.mismatchB),
        ...(!item.verdict || item.verdict === "N/A" ? [] : [row("Overlap verdict", item.verdict)]),
      ];
  }
}
