import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { bed3Schema, BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { bigBedFieldNames } from "../shared/autoSql";
import { rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

const source = "https://hgdownload3.gi.ucsc.edu/gbdb/hg38/snp";
const datasetSchema = z.enum(["dbSnp155", "dbSnp155Common"]);
export const dbSnpDatasets = {
  dbSnp155: {
    title: "All dbSNP (155)",
    url: `${source}/dbSnp155.bb`,
    display: "dense",
    detailSpan: 10_000,
  },
  dbSnp155Common: {
    title: "Common dbSNP (155)",
    url: `${source}/dbSnp155Common.bb`,
    display: "pack",
    detailSpan: 40_000,
  },
} as const;

export const variantClasses = z.enum(["snv", "mnv", "ins", "del", "delins", "identity"]);

// UCSC trackDb's dbSnp155ViewVariants freqSourceOrder, in file column order.
export const frequencySources = z.enum([
  "1000Genomes",
  "dbGaP_PopFreq",
  "TOPMED",
  "KOREAN",
  "SGDP_PRJ",
  "Qatari",
  "NorthernSweden",
  "Siberian",
  "TWINSUK",
  "TOMMO",
  "ALSPAC",
  "GENOME_DK",
  "GnomAD",
  "GoNL",
  "Estonian",
  "Vietnamese",
  "Korea1K",
  "HapMap",
  "PRJEB36033",
  "HGDP_Stanford",
  "Daghestan",
  "PAGE_STUDY",
  "Chileans",
  "MGP",
  "PRJEB37584",
  "GoESP",
  "ExAC",
  "GnomAD_exomes",
  "FINRISK",
  "PharmGKB",
  "PRJEB37766",
]);
export const labelParts = z.enum(["rs", "refAlt", "majorMinor", "maf", "consequence"]);
export const mafSchema = z.number().min(0).max(0.5);
export const detailSpanSchema = z.number().int().min(100).max(200_000);
export const maxRowsSchema = z.number().int().min(1).max(250);
export const graphHeightSchema = z.number().int().min(12).max(120);
export const graphMaximumSchema = z.number().min(0).max(100_000);
export const densityAggregations = z.enum(["mean", "max"]);

export const dbSnpConfigSchema = z.object({
  dataset: fetchOnChange(datasetSchema),
  url: fetchOnChange(httpUrlSchema),
  rowHeight: rowHeightSchema.default(16),
  maxRows: maxRowsSchema.default(100),
  detailSpan: fetchOnChange(detailSpanSchema.optional()),
  labels: z.array(labelParts).default(["rs", "refAlt"]),
  frequencySource: frequencySources.default("1000Genomes"),
  minMaf: mafSchema.default(0),
  classes: z.array(variantClasses).default([]),
  consequences: z.array(z.number().int().nonnegative()).default([]),
  properties: z.array(z.string()).default([]),
  graphHeight: graphHeightSchema.default(36),
  graphMaximum: graphMaximumSchema.default(0),
  graphAggregation: densityAggregations.default("mean"),
});

export type DbSnpConfig = z.output<typeof dbSnpConfigSchema>;
export type DbSnpDisplay = "dense" | "squish" | "pack" | "full";

const uintText = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative());
const alleleArray = z.string().transform(splitAutoSqlArray);

export const bigDbSnpSchema = z.object({
  name: z.string().regex(/^rs\d+$/),
  ref: z.string(),
  altCount: uintText,
  alts: alleleArray,
  shiftBases: uintText,
  freqSourceCount: uintText,
  minorAlleleFreq: z
    .string()
    .transform(splitAutoSqlArray)
    .pipe(
      z.array(
        z
          .string()
          .transform((value) => (/^(?:|-?inf|nan)$/i.test(value) ? undefined : Number(value)))
          .pipe(mafSchema.optional()),
      ),
    ),
  majorAllele: alleleArray,
  minorAllele: alleleArray,
  maxFuncImpact: uintText,
  class: variantClasses,
  ucscNotes: z
    .string()
    .transform(splitAutoSqlArray)
    .transform((parts) => parts.filter(Boolean)),
  _dataOffset: z
    .string()
    .regex(/^-?\d+$/)
    .transform(BigInt),
  _dataLen: z
    .string()
    .regex(/^-?\d+$/)
    .transform(Number)
    .pipe(z.number().int()),
});

export type DbSnpVariant = BigBedRecord<typeof bigDbSnpSchema>;

export const dbSnpFieldNames = bigBedFieldNames(bigDbSnpSchema);
const variantFields = dbSnpFieldNames.slice(3);

export function decodeDbSnpRecord(
  record: BigBedRecord<typeof bed3Schema>,
): DbSnpVariant | undefined {
  const { fields } = record;
  if (fields.length !== variantFields.length) {
    return undefined;
  }
  const parsed = bigDbSnpSchema.safeParse(
    Object.fromEntries(variantFields.map((name, index) => [name, fields[index]])),
  );
  if (!parsed.success) {
    return undefined;
  }
  const item = { ...record, ...parsed.data, fields: [] };
  return hasValidArrayCounts(item) ? item : undefined;
}

export function splitAutoSqlArray(text: string): string[] {
  if (!text) {
    return [];
  }
  const cells = text.split(",");
  if (text.endsWith(",")) {
    cells.pop();
  }
  return cells;
}

export function hasValidArrayCounts(item: DbSnpVariant): boolean {
  return (
    (item.freqSourceCount === 0 || item.freqSourceCount === frequencySources.options.length) &&
    item.alts.length === item.altCount &&
    item.minorAlleleFreq.length === item.freqSourceCount &&
    item.majorAllele.length === item.freqSourceCount &&
    item.minorAllele.length === item.freqSourceCount &&
    item.shiftBases <= item.end - item.start
  );
}
