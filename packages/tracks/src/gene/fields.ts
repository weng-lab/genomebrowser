import {
  formatGenomicInterval,
  type TrackTooltipProps,
  type TrackTooltipRow,
} from "../shared/tooltips";
import type {
  GeneInteractionTarget,
  GenePart,
  GeneTranscriptPart,
  MergedGenePart,
} from "./interactions";
import type { FeatureDetailsFields } from "../shared/featureFieldDetails";
import type { GeneTranscript } from "./types";

/** How a list, such as a merged part's supporting transcripts, is shown. */
type ListFormat<Value> = (values: readonly string[]) => Value;

type GeneRow<ListValue> = { label: string; value: string | ListValue };

/**
 * What a gene, transcript, or part shows in its tooltip. Long lists, such as a merged part's
 * supporting transcripts, are shortened to two names and a count.
 */
export function geneFields(item: GeneInteractionTarget): TrackTooltipProps {
  return geneRows(item, compactList);
}

/**
 * What a gene, transcript, or part shows in its details: its tooltip's fields, with lists kept
 * whole so the details can show every name.
 */
export function geneDetailFields(item: GeneInteractionTarget): FeatureDetailsFields {
  return geneRows(item, (values) => values);
}

function geneRows<ListValue>(
  item: GeneInteractionTarget,
  list: ListFormat<ListValue>,
): { title: string; rows: GeneRow<ListValue>[] } {
  const feature = item.feature;
  if (item.kind === "part") {
    const rows: GeneRow<ListValue>[] = [
      { label: "Part", value: partLabel(item.part) },
      {
        label: "Location",
        value: formatGenomicInterval(item.part.start, item.part.end, feature.chromosome),
      },
      { label: "Length", value: `${item.part.end - item.part.start} bp` },
    ];
    if (item.part.source === "transcript" && feature.kind === "transcript") {
      rows.push(...transcriptRows(feature), ...transcriptPartRows(item.part, feature.exons.length));
    } else if (item.part.source === "merged" && feature.kind === "gene") {
      rows.push(...mergedPartRows(item.part, feature.transcripts, list));
    }
    return { title: feature.geneName || feature.geneId, rows };
  }

  const rows: GeneRow<ListValue>[] = [
    {
      label: "Location",
      value: formatGenomicInterval(feature.start, feature.end, feature.chromosome),
    },
    { label: "Strand", value: feature.strand },
  ];
  if (feature.kind === "transcript") {
    rows.push(...transcriptRows(feature));
  } else {
    rows.push({ label: "Transcripts", value: String(feature.transcripts.length) });
  }
  return { title: feature.geneName || feature.geneId, rows };
}

function transcriptRows(transcript: GeneTranscript): TrackTooltipRow[] {
  const rows: TrackTooltipRow[] = [
    { label: "Transcript Name", value: transcript.transcriptName },
    { label: "Transcript ID", value: transcript.transcriptId },
  ];
  const { maneStat, ncbiId } = transcript.attributes;
  if (typeof maneStat === "string" && typeof ncbiId === "string") {
    rows.push({ label: "MANE status", value: maneStat }, { label: "RefSeq ID", value: ncbiId });
  }
  return rows;
}

function transcriptPartRows(part: GeneTranscriptPart, exonCount: number): TrackTooltipRow[] {
  const index = part.metadata.transcriptionIndex + 1;
  const rows: TrackTooltipRow[] = [
    {
      label: part.kind === "intron" ? "Intron" : "Exon",
      value: `${index} of ${part.kind === "intron" ? Math.max(0, exonCount - 1) : exonCount}`,
    },
  ];
  if (part.kind === "utr") {
    rows.push({ label: "UTR", value: part.metadata.side === "5-prime" ? "5′" : "3′" });
  } else if (part.kind === "cds") {
    rows.push({
      label: "Frame",
      value: part.metadata.frame < 0 ? "Not set" : String(part.metadata.frame),
    });
  }
  return rows;
}

function mergedPartRows<ListValue>(
  part: MergedGenePart,
  transcripts: readonly GeneTranscript[],
  list: ListFormat<ListValue>,
): GeneRow<ListValue>[] {
  const metadata =
    part.kind === "intron" ? part.segments.map((segment) => segment.metadata) : [part.metadata];
  const supportingTranscripts = uniqueValues(
    metadata.flatMap(({ winningContributions }) =>
      winningContributions.map(({ transcriptId }) => transcriptId),
    ),
  );
  const overriddenKinds = uniqueValues(
    metadata.flatMap(({ overriddenContributions }) =>
      overriddenContributions.map(({ kind }) => partLabel({ kind })),
    ),
  );
  const transcriptNames = new Map(
    transcripts.map((transcript) => [transcript.transcriptId, transcript.transcriptName]),
  );
  const rows: GeneRow<ListValue>[] = [
    {
      label: "Supported by",
      value: list(
        supportingTranscripts.map(
          (transcriptId) => transcriptNames.get(transcriptId) ?? transcriptId,
        ),
      ),
    },
  ];
  if (part.kind === "utr" && part.metadata.utrSides.length > 0) {
    rows.push({
      label: "UTR",
      value: part.metadata.utrSides.map((side) => (side === "5-prime" ? "5′" : "3′")).join(", "),
    });
  }
  if (overriddenKinds.length > 0) {
    rows.push({ label: "Also called", value: overriddenKinds.join(", ") });
  }
  return rows;
}

function uniqueValues(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function compactList(values: readonly string[]): string {
  if (values.length <= 3) return values.join(", ");
  return `${values.slice(0, 2).join(", ")} +${values.length - 2}`;
}

function partLabel(part: Pick<GenePart, "kind">): string {
  switch (part.kind) {
    case "cds":
      return "CDS";
    case "utr":
      return "UTR";
    case "noncoding-exon":
      return "Noncoding exon";
    case "intron":
      return "Intron";
  }
}
