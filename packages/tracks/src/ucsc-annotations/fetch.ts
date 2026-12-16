import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import {
  BigBedReadLimitError,
  type BigBedFileOptions,
  type BigBedRecord,
  type BigBedSummaryRecord,
} from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import { getCachedBigBedFile, readBigBedSummaries } from "../shared/cachedFiles";
import {
  gapSchema,
  segmentalDuplicationSchema,
  simpleRepeatSchema,
  type UcscAnnotation,
  type UcscAnnotationConfig,
} from "./schema";

type Coverage = { kind: "summary"; bins: BigBedSummaryRecord[] } | { kind: "zoom-in" };
export type UcscAnnotationData = { kind: "items"; items: UcscAnnotation[] } | Coverage;

const detailLimit = { maxRecords: 4_000, maxDataBytes: 8 * 1024 * 1024 };

export async function fetchUcscAnnotations({
  track: { config },
  demand: { region, width },
  resources,
  signal,
}: TrackFetchContext<UcscAnnotationConfig>): Promise<UcscAnnotationData> {
  async function read<Schema extends z.ZodObject>(
    schema: BigBedFileOptions<Schema>["schema"],
    standardFields: number,
    annotation: (row: BigBedRecord<Schema>) => UcscAnnotation,
  ): Promise<UcscAnnotationData> {
    const file = getCachedBigBedFile(resources, config.url, schema);
    const metadata = await file.getMetadata({ signal });
    const fields = bigBedFieldNames(schema);
    if (bigBedLayoutMismatch(metadata, standardFields, fields)) {
      throw new Error(
        `Expected a UCSC ${config.dataset} BigBed with BED${standardFields}+${fields.length - standardFields} and its AutoSQL fields.`,
      );
    }

    try {
      const rows = await file.read(region, { ...detailLimit, signal });
      return { kind: "items", items: rows.map(annotation) };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) throw error;
    }

    const bins = await readBigBedSummaries(
      file,
      metadata.zoomLevels,
      region,
      Math.min(1024, width),
      signal,
    );
    return bins ? { kind: "summary", bins } : { kind: "zoom-in" };
  }

  const { dataset } = config;
  switch (dataset) {
    case "simpleRepeat":
      return read(simpleRepeatSchema, 4, (row) => ({ ...row, dataset }));
    case "gap":
      return read(gapSchema, 3, (row) => ({ ...row, dataset }));
    case "genomicSuperDups":
      return read(segmentalDuplicationSchema, 6, (row) => ({ ...row, dataset }));
  }
}
