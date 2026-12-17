import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedFileOptions, BigBedRecord } from "@weng-lab/genomic-reader";
import type { z } from "zod";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import { variantCategory } from "./presentation";
import {
  dgvGoldSchema,
  dgvStandardSchema,
  type DgvConfig,
  type DgvVariant,
  type DgvVariantRecord,
} from "./schema";

export type DgvData = BigBedIntervalData<DgvVariant>;

const standardFields = bigBedFieldNames(dgvStandardSchema);
const goldFields = bigBedFieldNames(dgvGoldSchema);

export async function fetchDgv(context: TrackFetchContext<DgvConfig>): Promise<DgvData> {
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
  toVariant: (record: BigBedRecord<Schema>) => DgvVariantRecord,
): Promise<DgvData> {
  const file = getCachedBigBedFile<Schema>(resources, config.url, schema);
  const metadata = await file.getMetadata({ signal });
  if (bigBedLayoutMismatch(metadata, standardColumns, names)) {
    throw new Error(`The BigBed layout does not match the UCSC ${config.dataset} schema.`);
  }

  const data = await readBigBedItemsOrSummary(file, metadata, region, width, signal);
  if (data.kind !== "items") return data;

  const items = data.items.map((record) => {
    const variant = toVariant(record);
    return { ...variant, category: variantCategory(variant) };
  });
  return { kind: "items", items };
}
