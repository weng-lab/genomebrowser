import type { GenomicRegion, TrackFetchContext } from "@weng-lab/genomebrowser";
import { BigBedReadLimitError } from "@weng-lab/genomic-reader";
import type {
  BigBedFile,
  BigBedMetadata,
  BigBedRecord,
  BigBedSummaryRecord,
} from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { getCachedBigBedFile } from "../shared/cachedFiles";
import { bigBedLayoutMismatch } from "../shared/autoSql";
import { interpretationSchema, snvWindowCoverage, submissionSchema, variantSchema } from "./schema";
import type { ClinVarConfig } from "./schema";

export type ClinVarVariant = BigBedRecord<typeof variantSchema>;
export type ClinVarInterpretation = BigBedRecord<typeof interpretationSchema>;
export type ClinVarSubmission = BigBedRecord<typeof submissionSchema>;
export type ClinVarSubmissionLoader = (
  url: string,
  item: ClinVarInterpretation,
  signal: AbortSignal,
) => Promise<ClinVarSubmission[]>;

export type ClinVarItem =
  | (ClinVarVariant & { kind: "variant" })
  | (ClinVarInterpretation & { kind: "interpretation" })
  | {
      kind: "merged";
      chromosome: string;
      start: number;
      end: number;
      variants: readonly ClinVarVariant[];
    };

export type ClinVarData =
  | { kind: "variants"; records: ClinVarVariant[] }
  | {
      kind: "interpretations";
      records: ClinVarInterpretation[];
      loadSubmissions: ClinVarSubmissionLoader;
    }
  | { kind: "coverage"; summaries: BigBedSummaryRecord[]; reason: "window" | "items" }
  | { kind: "zoom-in"; reason: "window" | "items" };

const regionalLimit = {
  maxRecords: 50_000,
  maxDataBytes: 8 * 1024 * 1024,
  includeBoundaryInsertions: true,
};

export async function fetchClinVar({
  track: { config },
  demand: { region, visibleRegion, assembly, width },
  signal,
  resources,
}: TrackFetchContext<ClinVarConfig>): Promise<ClinVarData> {
  if (assembly.id !== "hg38") {
    throw new Error("UCSC ClinVar tracks require the hg38 assembly.");
  }
  if (config.dataset === "clinvarSubLolly") {
    const file = getCachedBigBedFile(resources, config.url, interpretationSchema);
    validateClinVarLayout(
      await file.getMetadata({ signal }),
      interpretationSchema,
      9,
      config.dataset,
    );
    try {
      const records = await file.read(region, { signal, ...regionalLimit });
      return {
        kind: "interpretations",
        records,
        loadSubmissions: (url, item, signal) =>
          readClinVarSubmissions(
            getCachedBigBedFile(resources, url, submissionSchema),
            item,
            signal,
          ),
      };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) {
        throw error;
      }
      return { kind: "zoom-in", reason: "items" };
    }
  }

  const file = getCachedBigBedFile(resources, config.url, variantSchema);
  const metadata = await file.getMetadata({ signal });
  validateClinVarLayout(metadata, variantSchema, 12, config.dataset);
  if (
    config.dataset === "clinvarMain" &&
    visibleRegion.end - visibleRegion.start > snvWindowCoverage
  ) {
    return readCoverage("window");
  }
  try {
    const records = await file.read(region, {
      signal,
      ...regionalLimit,
      maxRecords: 6000,
      maxDataBytes: 4 * 1024 * 1024,
    });
    return { kind: "variants", records };
  } catch (error) {
    if (!(error instanceof BigBedReadLimitError)) {
      throw error;
    }
    return readCoverage("items");
  }

  async function readCoverage(reason: "window" | "items"): Promise<ClinVarData> {
    // UCSC targets two samples per pixel and chooses an indexed reduction at or below that size.
    const target = (region.end - region.start) / Math.max(1, width) / 2;
    const reduction =
      metadata.zoomLevels.filter((level) => level <= target).at(-1) ?? metadata.zoomLevels[0];
    if (reduction === undefined) {
      return { kind: "zoom-in", reason };
    }
    return {
      kind: "coverage",
      reason,
      summaries: await file.readZoomLevel(region, reduction, { signal }),
    };
  }
}

async function readClinVarSubmissions(
  file: BigBedFile<typeof submissionSchema>,
  circle: ClinVarInterpretation,
  signal: AbortSignal,
): Promise<ClinVarSubmission[]> {
  validateClinVarLayout(await file.getMetadata({ signal }), submissionSchema, 9, "clinvarSub");
  const region: GenomicRegion = {
    chromosome: circle.chromosome,
    start: circle.start,
    end: Math.max(circle.start + 1, circle.end),
  };
  const variants = new Set(circle.variantIds);
  const accessions = new Set(circle.subIds);
  const candidates = await file.read(region, {
    signal,
    maxRecords: 10_000,
    maxDataBytes: 2 * 1024 * 1024,
    includeBoundaryInsertions: true,
  });
  return candidates.filter(
    (row) =>
      row.start === circle.start &&
      row.end === circle.end &&
      row.score === circle.score &&
      variants.has(row.varId) &&
      accessions.has(row.scv),
  );
}

function validateClinVarLayout<Schema extends z.ZodObject>(
  metadata: BigBedMetadata,
  schema: Schema,
  definedFieldCount: number,
  source: string,
) {
  const expected = ["chrom", "chromStart", "chromEnd", ...Object.keys(schema.shape)];
  if (bigBedLayoutMismatch(metadata, definedFieldCount, expected)) {
    throw new Error(`The BigBed AutoSQL layout does not match UCSC ${source}.`);
  }
}
