import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { bed9ReservedSchema, bedSchemas } from "../shared/bedSchemas";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

export const variantFilters = ["all", "gain", "loss", "inversion", "mixed", "other"] as const;

export const dgvConfigSchema = z.object({
  url: fetchOnChange(httpUrlSchema),
  dataset: fetchOnChange(z.enum(["dgvMerged", "dgvSupporting", "dgvGold"])),
  rowHeight: rowHeightSchema.default(14),
  maxRows: maxRowsSchema.default(100),
  colorMode: z.enum(["variant", "track"]).default("variant"),
  variantFilter: z.enum(variantFilters).default("all"),
});

export type DgvConfig = z.output<typeof dgvConfigSchema>;

const count = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative());
const optionalCount = z.union([count, z.literal("").transform(() => undefined)]);
const blockArray = z
  .string()
  .regex(/^(?:\d+(?:,\d+)*,?)?$/)
  .transform((value) => (value === "" ? [] : value.replace(/,$/, "").split(",").map(Number)))
  .pipe(z.array(z.number().int().nonnegative()));

export const dgvStandardSchema = bedSchemas.bed9.omit({ color: true }).extend({
  itemRgb: bedSchemas.bed9.shape.color,
  varType: z.string().min(1),
  reference: z.string(),
  pubMedId: optionalCount,
  method: z.string(),
  platform: z.string(),
  mergedVariants: z.string(),
  supportingVariants: z.string(),
  sampleSize: optionalCount,
  observedGains: optionalCount,
  observedLosses: optionalCount,
  cohortDescription: z.string(),
  genes: z.string(),
  samples: z.string(),
  _size: count,
});

export const dgvGoldSchema = bed9ReservedSchema.extend({
  blockCount: count,
  blockSizes: blockArray,
  chromStarts: blockArray,
  dgvID: z.string(),
  variant_type: z.string().min(1),
  variant_sub_type: z.string(),
  inner_rank: count,
  num_variants: count,
  variants: z.string(),
  num_studies: count,
  Studies: z.string(),
  num_platforms: count,
  Platforms: z.string(),
  number_of_algorithms: count,
  algorithms: z.string(),
  num_samples: count,
  samples: z.string(),
  Frequency: z.string(),
  PopulationSummary: z.string(),
  num_unique_samples_tested: count,
});

export type DgvVariantRecord =
  | (BigBedRecord<typeof dgvStandardSchema> & { kind: "standard" })
  | (BigBedRecord<typeof dgvGoldSchema> & { kind: "gold" });

export type DgvVariantCategory = Exclude<DgvConfig["variantFilter"], "all">;
export type DgvVariant = DgvVariantRecord & { category: DgvVariantCategory };
