import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { maxDetailedRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

const datasetSchema = z.enum(["simpleRepeat", "gap", "genomicSuperDups"]);

export const ucscAnnotationConfigSchema = z.object({
  dataset: fetchOnChange(datasetSchema),
  url: fetchOnChange(httpUrlSchema),
  rowHeight: rowHeightSchema.default(14),
  maxRows: maxDetailedRowsSchema.default(100),
});

export type UcscAnnotationConfig = z.output<typeof ucscAnnotationConfigSchema>;
export type UcscAnnotationDataset = z.output<typeof datasetSchema>;

const numeric = z.string().trim().min(1).transform(Number);
const integer = numeric.pipe(z.number().int());
const unsigned = numeric.pipe(z.number().int().nonnegative());
const decimal = numeric.pipe(z.number());

export const simpleRepeatSchema = z.object({
  name: z.string(),
  period: unsigned,
  copyNum: decimal,
  consensusSize: unsigned,
  perMatch: unsigned,
  perIndel: unsigned,
  score: unsigned,
  A: unsigned,
  C: unsigned,
  G: unsigned,
  T: unsigned,
  entropy: decimal,
  sequence: z.string(),
});

export const gapSchema = z.object({
  ix: integer,
  n: z.string().length(1),
  size: unsigned,
  type: z.string().min(1),
  bridge: z.string(),
});

export const segmentalDuplicationSchema = z.object({
  name: z.string(),
  score: unsigned,
  strand: z.enum(["+", "-", "."]),
  otherChrom: z.string().min(1),
  otherStart: unsigned,
  otherEnd: unsigned,
  otherSize: unsigned,
  uid: unsigned,
  posBasesHit: unsigned,
  testResult: z.string(),
  verdict: z.string(),
  chits: z.string(),
  ccov: z.string(),
  alignfile: z.string(),
  alignL: unsigned,
  indelN: unsigned,
  indelS: unsigned,
  alignB: unsigned,
  matchB: unsigned,
  mismatchB: unsigned,
  transitionsB: unsigned,
  transversionsB: unsigned,
  fracMatch: decimal,
  fracMatchIndel: decimal,
  jcK: decimal,
  k2K: decimal,
});

export type UcscAnnotation =
  | (BigBedRecord<typeof simpleRepeatSchema> & { dataset: "simpleRepeat" })
  | (BigBedRecord<typeof gapSchema> & { dataset: "gap" })
  | (BigBedRecord<typeof segmentalDuplicationSchema> & { dataset: "genomicSuperDups" });
