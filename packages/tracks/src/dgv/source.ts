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
import { dgvGoldSchema, dgvStandardSchema, type DgvConfig, type DgvVariant } from "./schema";

export type DgvData =
  | { kind: "items"; items: DgvVariant[] }
  | { kind: "summary"; bins: BigBedSummaryRecord[] }
  | { kind: "zoom-in" };

const maxDetailSpan = 5_000_000;
const maxRecords = 4_000;
const maxDataBytes = 8 * 1024 * 1024;
const standardFields = bigBedFieldNames(dgvStandardSchema);
const goldFields = bigBedFieldNames(dgvGoldSchema);

export function fetchDgv(context: TrackFetchContext<DgvConfig>): Promise<DgvData> {
  if (context.demand.assembly.id !== "hg38") {
    throw new Error("DGV Structural Variation requires the hg38 assembly.");
  }
  return context.track.config.dataset === "dgvGold"
    ? readDgv(context, dgvGoldSchema, 12, goldFields, (record) => ({ ...record, kind: "gold" }))
    : readDgv(context, dgvStandardSchema, 9, standardFields, (record) => ({
        ...record,
        kind: "standard",
      }));
}

async function readDgv<Schema extends z.ZodObject>(
  { track: { config }, demand: { region, width }, resources, signal }: TrackFetchContext<DgvConfig>,
  schema: BigBedFileOptions<Schema>["schema"],
  standardColumns: number,
  names: readonly string[],
  toVariant: (record: BigBedRecord<Schema>) => DgvVariant,
): Promise<DgvData> {
  const file = getCachedBigBedFile<Schema>(resources, config.url, schema);
  const metadata = await file.getMetadata({ signal });
  if (bigBedLayoutMismatch(metadata, standardColumns, names)) {
    throw new Error(`The BigBed layout does not match the UCSC ${config.dataset} schema.`);
  }

  if (region.end - region.start <= maxDetailSpan) {
    try {
      const records = await file.read(region, {
        signal,
        maxRecords,
        maxDataBytes,
        includeBoundaryInsertions: true,
      });
      return { kind: "items", items: records.map(toVariant) };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) throw error;
    }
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
