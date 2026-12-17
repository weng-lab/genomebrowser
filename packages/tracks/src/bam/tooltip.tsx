import type { BamRecord } from "@weng-lab/genomic-reader";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import { alignmentFields } from "./fields";
import type { BamCoverageBin, BamJunction, BamTooltipItem } from "./types";

const depthFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function BamTooltip({ item }: { item: BamTooltipItem }) {
  if (!("kind" in item)) return <AlignmentTooltip item={item} />;
  if (item.kind === "coverage") return <CoverageTooltip item={item} />;
  return <JunctionTooltip item={item} />;
}

function CoverageTooltip({ item }: { item: BamCoverageBin }) {
  const bases = item.end - item.start;
  const location = formatGenomicInterval(item.start, item.end, item.chromosome);
  if (bases === 1)
    return (
      <TrackTooltip
        title="Coverage"
        rows={[
          { label: "Location", value: location },
          { label: "Strand", value: item.strand === "+" ? "+ (forward)" : "- (reverse)" },
          { label: "Depth", value: `${item.max.toLocaleString()} alignments` },
        ]}
      />
    );
  return (
    <TrackTooltip
      title={`Coverage across ${bases.toLocaleString()} bases`}
      rows={[
        { label: "Location", value: location },
        { label: "Strand", value: item.strand === "+" ? "+ (forward)" : "- (reverse)" },
        { label: "Mean depth", value: depthFormatter.format(item.mean) },
        { label: "Max depth", value: item.max.toLocaleString() },
      ]}
    />
  );
}

function JunctionTooltip({ item }: { item: BamJunction }) {
  return (
    <TrackTooltip
      title="Splice junction"
      rows={[
        { label: "Intron", value: formatGenomicInterval(item.start, item.end, item.chromosome) },
        { label: "Strand", value: item.strand === "+" ? "+ (forward)" : "- (reverse)" },
        { label: "Span", value: `${(item.end - item.start).toLocaleString()} bp` },
        { label: "Support", value: `${item.support.toLocaleString()} alignments` },
      ]}
    />
  );
}

/** The fields that can run to thousands of characters, which the tooltip shortens. */
const shortened = new Set(["CIGAR", "Sequence"]);
const short = (value: string) => (value.length > 80 ? value.slice(0, 77) + "…" : value);

function AlignmentTooltip({ item }: { item: BamRecord }) {
  const { title, rows } = alignmentFields(item);
  return (
    <TrackTooltip
      title={title}
      rows={rows.flatMap(({ label, value }) =>
        (
          (shortened.has(label) ? short(value) : value).match(/.{1,32}(?:\s|$)|.{1,32}/g) ?? [""]
        ).map((line, index) => ({
          label: index === 0 ? label : "",
          value: line.trim(),
        })),
      )}
    />
  );
}
