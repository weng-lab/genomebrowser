import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { getCachedBigBedFile } from "../../shared/cachedFiles";
import { isManeSchema, maneExtensionCount, maneSchemaError, parseManeFields } from "./mane";
import { bigGenePredSchema } from "./schema";
import { publishObservedGeneTags } from "./tagCatalog";
import type {
  BigGenePredPlusV1Source,
  BigGenePredSource,
  GeneAttributes,
  GeneData,
  GeneExon,
  GeneTranscript,
} from "../types";
import type { GeneConfig } from "../schema";

type BigGenePredRecord = BigBedRecord<typeof bigGenePredSchema>;

export async function fetchGene({
  track: { config },
  demand: { region },
  resources,
  signal,
}: TrackFetchContext<GeneConfig>): Promise<GeneData> {
  const file = getCachedBigBedFile(resources, config.url, bigGenePredSchema);
  const rows = await file.read(region, { signal });
  const hasManeExtension = rows.some((row) => row.fields.length === maneExtensionCount);
  if (hasManeExtension && !isManeSchema(await file.getMetadata({ signal }))) {
    throw new Error(maneSchemaError);
  }
  const transcripts = rows.map((row) => parseBigGenePredRecord(row, hasManeExtension));
  publishObservedGeneTags(
    config.url,
    transcripts.flatMap((transcript) => transcript.tags),
  );
  return transcripts;
}

export function parseBigGenePredRecord(row: BigGenePredRecord, isMane = false): GeneTranscript {
  const label = row.name || "unnamed transcript";
  assertCoordinate(
    Number.isInteger(row.start) && row.start >= 0,
    label,
    "start must be a non-negative integer",
  );
  assertCoordinate(
    Number.isInteger(row.end) && row.end > row.start,
    label,
    "end must be greater than start",
  );
  assertCoordinate(
    Number.isInteger(row.thickStart) && row.thickStart >= row.start && row.thickStart <= row.end,
    label,
    "thickStart must be inside the transcript interval",
  );
  assertCoordinate(
    Number.isInteger(row.thickEnd) && row.thickEnd >= row.thickStart && row.thickEnd <= row.end,
    label,
    "thickEnd must be between thickStart and the transcript end",
  );

  if (
    row.blockSizes.length !== row.blockCount ||
    row.chromStarts.length !== row.blockCount ||
    row.exonFrames.length !== row.blockCount
  ) {
    throw new Error(
      `Invalid BigGenePred record ${label}: blockCount must match blockSizes, chromStarts, and exonFrames.`,
    );
  }

  const exons: GeneExon[] = [];
  for (let index = 0; index < row.blockCount; index += 1) {
    const offset = row.chromStarts[index];
    const size = row.blockSizes[index];
    const start = row.start + offset;
    const end = start + size;
    const previous = exons.at(-1);
    assertCoordinate(
      Number.isInteger(offset) && offset >= 0 && Number.isInteger(size) && size > 0,
      label,
      "block offsets must be non-negative integers and block sizes must be positive integers",
    );
    assertCoordinate(
      start >= row.start && end <= row.end,
      label,
      "every block must be inside the transcript interval",
    );
    assertCoordinate(
      !previous || start >= previous.end,
      label,
      "blocks must be ordered and non-overlapping",
    );
    const frameIndex = row.strand === "+" ? index : row.blockCount - index - 1;
    const frame = row.exonFrames[frameIndex];
    assertCoordinate(
      frame === -1 || frame === 0 || frame === 1 || frame === 2,
      label,
      "exon frames must be -1, 0, 1, or 2",
    );
    exons.push({ start, end, frame });
  }
  assertCoordinate(
    exons[0]?.start === row.start,
    label,
    "the first block must start at the transcript start",
  );
  assertCoordinate(
    exons.at(-1)?.end === row.end,
    label,
    "the last block must end at the transcript end",
  );

  const mane = isMane ? parseManeFields(row.fields, label) : undefined;
  const expanded = isMane ? undefined : parseExpandedFields(row.fields, label);
  const geneName = row.geneName2.trim() || row.geneName;
  const transcriptName = row.name2.trim() || row.name;
  const source: BigGenePredSource | BigGenePredPlusV1Source = {
    ...row,
    blockSizes: [...row.blockSizes],
    chromStarts: [...row.chromStarts],
    exonFrames: [...row.exonFrames],
    fields: mane ? [...row.fields] : [],
    ...expanded,
  };
  return {
    kind: "transcript",
    chromosome: row.chromosome,
    start: row.start,
    end: row.end,
    strand: row.strand,
    transcriptId: row.name,
    transcriptName: mane ? geneName || transcriptName : transcriptName,
    geneId: row.geneName,
    geneName,
    tags: mane ? [mane.maneStat] : parseTags(expanded?.tags ?? ""),
    attributes: mane ?? (expanded ? parseAttributes(expanded.attributes, label) : {}),
    exons,
    source,
  };
}

function parseTags(tags: string) {
  return [
    ...new Set(
      tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

function parseExpandedFields(
  fields: string[],
  label: string,
): Pick<BigGenePredPlusV1Source, "tags" | "attributes"> | undefined {
  if (fields.length === 0) return undefined;
  if (fields.length !== 2) {
    throw new Error(
      `Invalid BigGenePred record ${label}: expected either the standard fields or the tags and attributes extension.`,
    );
  }
  return { tags: fields[0], attributes: fields[1] };
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function parseAttributes(value: string, label: string): GeneAttributes {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`Invalid BigGenePred record ${label}: attributes must be valid JSON.`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid BigGenePred record ${label}: attributes must be a JSON object.`);
  }

  const attributes: GeneAttributes = {};
  const entries: [string, unknown][] = Object.entries(parsed);
  for (const [key, attribute] of entries) {
    if (typeof attribute === "string") {
      attributes[key] = attribute;
    } else if (isStringList(attribute)) {
      attributes[key] = [...attribute];
    } else {
      throw new Error(
        `Invalid BigGenePred record ${label}: attribute values must be strings or string arrays.`,
      );
    }
  }
  return attributes;
}

function assertCoordinate(condition: boolean, label: string, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid BigGenePred record ${label}: ${message}.`);
}
