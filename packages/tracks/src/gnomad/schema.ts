import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import type { GeneGlyphGeometry } from "../gene/render/glyph/GeneGlyph";
import { bed9ReservedSchema, bedSchemas } from "../shared/bedSchemas";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

const baseUrl = "https://hgdownload.soe.ucsc.edu/gbdb/hg38/gnomAD/";

export const gnomadDatasetUrls = {
  gnomadExomesVariantsV4_1: `${baseUrl}v4.1.1/exomes/exomes.bb`,
  gnomadGenomesVariantsV4_1: `${baseUrl}v4.1.1/genomes/genomes.bb`,
  gnomadCopyNumberVariants: `${baseUrl}v4/cnv/gnomad.v4.1.cnv.all.bb`,
  pliByTranscriptV4_1_1: `${baseUrl}pLI/pliByTranscript.v4.1.1.bb`,
  missenseByTranscriptV4_1_1: `${baseUrl}pLI/missenseByTranscript.v4.1.1.bb`,
} as const;

export const annotations = ["pLoF", "missense", "synonymous", "other"] as const;
export const qualityFlags = [
  "PASS",
  "InbreedingCoeff",
  "RF",
  "AC0",
  "AS_VQSR",
  "indel_stack",
  "npg",
] as const;
export const consequences = [
  "3_prime_UTR_variant",
  "5_prime_UTR_variant",
  "NMD_transcript_variant",
  "coding_sequence_variant",
  "frameshift_variant",
  "incomplete_terminal_codon_variant",
  "inframe_deletion",
  "inframe_insertion",
  "intron_variant",
  "mature_miRNA_variant",
  "missense_variant",
  "non_coding_transcript_exon_variant",
  "non_coding_transcript_variant",
  "protein_altering_variant",
  "splice_acceptor_variant",
  "splice_donor_variant",
  "splice_region_variant",
  "start_lost",
  "start_retained_variant",
  "stop_gained",
  "stop_lost",
  "stop_retained_variant",
  "synonymous_variant",
  "transcript_ablation",
] as const;
export const variantLabels = ["rsId", "displayName"] as const;
export const transcriptLabels = ["transcript", "gene"] as const;
export const cnvTypes = ["all", "DEL", "DUP"] as const;
export const colorModes = ["source", "track"] as const;

const fraction = z.number().min(0).max(1);
const probabilityRange = range(fraction);
const zScoreRange = range(z.number());

function range(bound: z.ZodNumber) {
  return z
    .object({ min: bound.optional(), max: bound.optional() })
    .refine(
      ({ min, max }) => min === undefined || max === undefined || min <= max,
      "Minimum must be less than or equal to maximum.",
    );
}

export const gnomadConfigSchema = z.object({
  url: fetchOnChange(httpUrlSchema),
  dataset: fetchOnChange(
    z.enum(Object.keys(gnomadDatasetUrls) as (keyof typeof gnomadDatasetUrls)[]),
  ),
  rowHeight: rowHeightSchema.default(14),
  maxRows: maxRowsSchema.default(100),
  colorMode: z.enum(colorModes).default("source"),
  variantLabels: z.array(z.enum(variantLabels)).default(["displayName"]),
  transcriptLabels: z.array(z.enum(transcriptLabels)).default(["transcript"]),
  annotations: z.array(z.enum(annotations)).optional(),
  qualityFlags: z.array(z.enum(qualityFlags)).optional(),
  consequences: z.array(z.enum(consequences)).optional(),
  minimumFrequency: fraction.default(0),
  cnvType: z.enum(cnvTypes).default("all"),
  siteFrequency: probabilityRange.optional(),
  sampleCount: range(z.number().int().nonnegative()).optional(),
  loeuf: range(z.number().nonnegative()).optional(),
  pli: probabilityRange.optional(),
  zScore: zScoreRange.optional(),
});

export type GnomadConfig = z.output<typeof gnomadConfigSchema>;
export type GnomadDataset = GnomadConfig["dataset"];

export function isVariantDataset(dataset: GnomadDataset) {
  return dataset === "gnomadExomesVariantsV4_1" || dataset === "gnomadGenomesVariantsV4_1";
}

const text = z.string().transform((value) => {
  const trimmed = value.trim();
  return /^(?:NA|N\/A|\.)?$/i.test(trimmed) ? undefined : trimmed;
});
const list = z.string().transform((value) => [
  ...new Set(
    value
      .split(/[,;]/)
      .map((part) => part.trim())
      .filter((part) => part && !/^(?:NA|N\/A|\.)$/i.test(part)),
  ),
]);
const numericText = z.string().transform((value) => {
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
});
const optionalCount = numericText.transform((value) =>
  value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : undefined,
);
const optionalFraction = numericText.transform((value) =>
  value !== undefined && value >= 0 && value <= 1 ? value : undefined,
);
const unsignedInteger = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative());
const blockArray = z
  .string()
  .regex(/^\d+(?:,\d+)*,?$/)
  .transform((value) => value.replace(/,$/, "").split(",").map(Number))
  .pipe(z.array(z.number().int().nonnegative()));

export const gnomadVariantSchema = bed9ReservedSchema.extend({
  ref: text,
  alt: text,
  FILTER: list,
  AC: optionalCount,
  AN: optionalCount,
  AF: optionalFraction,
  faf95: optionalFraction,
  nhomalt: optionalCount,
  rsId: text,
  genes: list,
  annot: text,
  variation_type: list,
  _startPos: unsignedInteger,
  _displayName: text,
  grpmax: text,
  AC_grpmax: optionalCount,
  AN_grpmax: optionalCount,
  AF_grpmax: optionalFraction,
  nhomaltX: optionalCount,
  nhemi: optionalCount,
  _dataOffset: z.string().regex(/^\d+$/),
  _dataLen: unsignedInteger,
});

const itemRgbBed9 = bedSchemas.bed9
  .omit({ color: true })
  .extend({ itemRgb: bedSchemas.bed9.shape.color });

export const gnomadCnvSchema = itemRgbBed9.extend({
  svlen: numericText.transform((value) => (Number.isSafeInteger(value) ? value : undefined)),
  svtype: z.string(),
  genes: list,
  sc: optionalCount,
  sn: optionalCount,
  sf: optionalFraction,
  sc_xx: optionalCount,
  sn_xx: optionalCount,
  sf_xx: optionalFraction,
  sc_xy: optionalCount,
  sn_xy: optionalCount,
  sf_xy: optionalFraction,
});

const bed12 = itemRgbBed9.extend({
  strand: z.enum(["+", "-"]),
  blockCount: unsignedInteger.catch(0),
  blockSizes: blockArray.catch([]),
  chromStarts: blockArray.catch([]),
  _mouseOver: text,
});
const transcriptQuality = { constraintFlags: text, geneFlags: text, qualityMetrics: text };

export const gnomadLofSchema = bed12.extend({
  _loeuf: numericText,
  _pli: optionalFraction,
  geneName: text,
  synonymous: text,
  pLoF: text,
  ...transcriptQuality,
});

export const gnomadMissenseSchema = bed12.extend({
  _zscore: numericText,
  geneName: text,
  synonymous: text,
  missense: text,
  ...transcriptQuality,
});

export type Variant = BigBedRecord<typeof gnomadVariantSchema> & {
  kind: "variant";
  dataset: "gnomadExomesVariantsV4_1" | "gnomadGenomesVariantsV4_1";
};
export type Cnv = BigBedRecord<typeof gnomadCnvSchema> & { kind: "cnv" };
export type Lof = BigBedRecord<typeof gnomadLofSchema> & {
  kind: "lof";
  geometry: GeneGlyphGeometry;
};
export type Missense = BigBedRecord<typeof gnomadMissenseSchema> & {
  kind: "missense";
  geometry: GeneGlyphGeometry;
};
export type Transcript = Lof | Missense;
export type GnomadItem = Variant | Cnv | Transcript;
