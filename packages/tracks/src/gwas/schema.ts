import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

export const gwasConfigSchema = z.object({
  url: fetchOnChange(httpUrlSchema),
  rowHeight: rowHeightSchema.default(14),
  maxRows: maxRowsSchema.default(100),
});

export type GwasConfig = z.output<typeof gwasConfigSchema>;

/** Columns after the BED coordinates in UCSC's gwasCatalog table, in file order. */
export const gwasBedSchema = z.object({
  name: z.string().min(1),
  pubMedID: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative()),
  author: z.string(),
  pubDate: z.string(),
  journal: z.string(),
  title: z.string(),
  trait: z.string(),
  initSample: z.string(),
  replSample: z.string(),
  region: z.string(),
  genes: z.string(),
  riskAllele: z.string(),
  riskAlFreq: z.string(),
  pValue: z.string(),
  pValueDesc: z.string(),
  orOrBeta: z.string(),
  ci95: z.string(),
  platform: z.string(),
  cnv: z.enum(["Y", "N"]),
});

export type GwasAssociation = BigBedRecord<typeof gwasBedSchema>;
