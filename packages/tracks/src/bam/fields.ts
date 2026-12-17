import type { BamRecord } from "@weng-lab/genomic-reader";
import { formatGenomicInterval, type TrackTooltipProps } from "../shared/tooltips";

const flags: [number, string][] = [
  [1, "paired"],
  [2, "proper pair"],
  [8, "mate unmapped"],
  [16, "reverse strand"],
  [32, "mate reverse"],
  [64, "first in pair"],
  [128, "second in pair"],
  [256, "secondary"],
  [512, "quality check failed"],
  [1024, "duplicate"],
  [2048, "supplementary"],
];

/** An alignment's fields in full. The tooltip shortens and wraps the long ones. */
export function alignmentFields(item: BamRecord): TrackTooltipProps {
  const knownQualities = item.phredQualities?.filter((quality) => quality !== 255);
  const meanQuality = knownQualities?.length
    ? (knownQualities.reduce((sum, value) => sum + value, 0) / knownQualities.length).toFixed(1)
    : "Unavailable";
  const cigar = item.cigar.map(({ op, length }) => `${length}${op}`).join("") || "Unavailable";
  return {
    title: item.readName,
    rows: [
      { label: "Location", value: formatGenomicInterval(item.start, item.end, item.chromosome) },
      { label: "Strand", value: item.strand === "+" ? "+ (forward)" : "- (reverse)" },
      {
        label: "MAPQ",
        value: item.mappingQuality === 255 ? "Unavailable" : String(item.mappingQuality),
      },
      { label: "Read length", value: `${item.sequence.length.toLocaleString()} bases` },
      { label: "Span", value: `${(item.end - item.start).toLocaleString()} bp` },
      { label: "CIGAR", value: cigar },
      {
        label: "Flags",
        value: `${item.flags} (${
          flags
            .filter(([flag]) => item.flags & flag)
            .map(([, name]) => name)
            .join(", ") || "none"
        })`,
      },
      {
        label: "Mate",
        value: item.mate
          ? `${item.mate.chromosome}:${item.mate.start < 0 ? "unknown" : (item.mate.start + 1).toLocaleString()} (${item.mate.strand}${item.mate.unmapped ? ", unmapped" : ""})`
          : "Unavailable",
      },
      { label: "Template", value: String(item.templateLength) },
      { label: "Mean Phred", value: meanQuality },
      { label: "Sequence", value: item.sequence || "Unavailable" },
    ],
  };
}
