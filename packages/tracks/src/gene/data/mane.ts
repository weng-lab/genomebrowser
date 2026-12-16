import type { BigBedMetadata } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { bigBedLayoutMismatch } from "../../shared/autoSql";
import { bigGenePredSchema } from "./schema";

const maneFields = z.object({
  ensemblProtAcc: z.string(),
  ncbiId: z.string().min(1),
  ncbiGene: z.string(),
  ncbiProtAcc: z.string(),
  maneStat: z.enum(["MANE Select", "MANE Plus Clinical"]),
});
const extensionNames = Object.keys(maneFields.shape);
const maneFieldNames = [
  "chrom",
  "chromStart",
  "chromEnd",
  ...Object.keys(bigGenePredSchema.shape),
  ...extensionNames,
];

export const maneExtensionCount = extensionNames.length;
export const maneColumnCount = maneFieldNames.length;
export const maneSchemaError = "Expected the UCSC MANE BigGenePred schema (BED12+13).";

export function isManeSchema(metadata: BigBedMetadata) {
  return !bigBedLayoutMismatch(metadata, 12, maneFieldNames);
}

export function parseManeFields(fields: string[], transcriptId: string) {
  if (fields.length !== maneExtensionCount)
    throw new Error(`Invalid MANE record ${transcriptId}: expected five MANE fields.`);
  const record = maneFields.safeParse(
    Object.fromEntries(extensionNames.map((name, index) => [name, fields[index]])),
  );
  if (!record.success)
    throw new Error(`Invalid MANE record ${transcriptId}: invalid RefSeq ID or MANE status.`);
  return record.data;
}
