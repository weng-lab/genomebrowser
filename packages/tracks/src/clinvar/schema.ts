import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { bedSchemas } from "../shared/bedSchemas";
import { rowHeightSchema } from "../shared/layout/rowLayout";

const hg38 = "https://hgdownload.soe.ucsc.edu/gbdb/hg38";
export const clinVarDatasets = {
  clinvarMain: { title: "ClinVar SNVs", url: hg38 + "/bbi/clinvar/clinvarMain.bb" },
  clinvarCnv: { title: "ClinVar CNVs", url: hg38 + "/bbi/clinvar/clinvarCnv.bb" },
  clinvarSubLolly: {
    title: "ClinVar Interpretations",
    url: hg38 + "/clinvarSubLolly/clinvarSubLolly.bb",
  },
} as const;

export const clinVarDatasetSchema = z.enum(["clinvarMain", "clinvarCnv", "clinvarSubLolly"]);
export const submissionUrl = hg38 + "/clinvarSubLolly/clinvarSub.bb";
export const snvWindowCoverage = 10_000_000;
export const significanceLabels = [
  { value: 5, label: "P", description: "Pathogenic" },
  { value: 4, label: "LP", description: "Likely pathogenic" },
  { value: 3, label: "VUS", description: "Uncertain significance" },
  { value: 2, label: "LB", description: "Likely benign" },
  { value: 1, label: "B", description: "Benign" },
  { value: 0, label: "OTH", description: "Other" },
] as const;

const unsigned = z.coerce.number().int().nonnegative();
const integerList = z
  .string()
  .transform((text) => text.replace(/,$/, "").split(",").filter(Boolean).map(Number))
  .pipe(z.array(z.number().int().nonnegative()));
const bed9 = bedSchemas.bed9
  .omit({ color: true })
  .extend({ reserved: bedSchemas.bed9.shape.color });

export const variantSchema = bed9.extend({
  blockCount: unsigned,
  blockSizes: integerList,
  chromStarts: integerList,
  origName: z.string(),
  clinSign: z.string(),
  reviewStatus: z.string(),
  type: z.string(),
  geneId: z.string(),
  molConseq: z.string(),
  snpId: z.string(),
  nsvId: z.string(),
  rcvAcc: z.string(),
  testedInGtr: z.string(),
  phenotypeList: z.string(),
  phenotype: z.string(),
  origin: z.string(),
  assembly: z.string(),
  cytogenetic: z.string(),
  _jsonHgvsTable: z.string(),
  _hgvsProt: z.string(),
  numSubmit: z.string(),
  lastEval: z.string(),
  guidelines: z.string(),
  otherIds: z.string(),
  _mouseOver: z.string(),
  vcfDesc: z.string(),
  somImpactDesc: z.string(),
  oncogenDesc: z.string(),
  aggrGermClass: z.string(),
  aggrSomClassImpact: z.string(),
  aggrSomClassOnc: z.string(),
  _clinSignCode: z.string(),
  _originCode: z.string(),
  _allTypeCode: z.string(),
  _varLen: unsigned,
  _starCount: unsigned,
  _variantId: z.coerce.number().int(),
  _dbVarSsvId: z.string(),
  vcvId: z.string(),
  _vcvIdVersion: z.string(),
  _label: z.string(),
});

export const interpretationSchema = bed9.extend({
  score: z.coerce.number().int().min(0).max(5),
  lollySize: unsigned,
  changes: z.string(),
  variantIds: integerList,
  subIds: z.string().transform((text) =>
    text
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  ),
  _mouseOver: z.string(),
});

export const submissionSchema = bed9.extend({
  origName: z.string(),
  subGeneSymbol: z.string(),
  molConseq: z.string(),
  snpId: z.string(),
  varId: z.coerce.number().int(),
  clinSign: z.string(),
  reviewStatus: z.string(),
  dateLastEval: z.string(),
  description: z.string(),
  subPhenoInfo: z.string(),
  repPhenoInfo: z.string(),
  revStatus: z.string(),
  collMethod: z.string(),
  originCounts: z.string(),
  submitter: z.string(),
  scv: z.string(),
  explOfInterp: z.string(),
});

export const snvSignificances = {
  BN: "Benign",
  LB: "Likely benign",
  CF: "Conflicting",
  PG: "Pathogenic",
  LP: "Likely pathogenic",
  RF: "Risk factor",
  OT: "Other",
  VUS: "Uncertain significance",
} as const;
export const cnvSignificances = {
  BN: "Benign",
  LB: "Likely benign",
  CF: "Conflicting",
  PG: "Pathogenic",
  LP: "Likely pathogenic",
  UC: "Uncertain significance",
  OT: "Other",
} as const;
export const origins = {
  GERM: "Germline",
  SOM: "Somatic",
  GERMSOM: "Germline/somatic",
  NOVO: "De novo",
  UNK: "Unknown",
} as const;
export const variantTypes = {
  SUBST: "Single nucleotide variant",
  STRUCT: "Translocation and fusion",
  LOSS: "Deletion and copy loss",
  GAIN: "Duplication and copy gain",
  INS: "Indel and insertion",
  INV: "Inversion",
  SEQALT: "Undetermined",
  SEQLEN: "Repeat change",
} as const;
export const consequences = [
  "genic downstream transcript variant",
  "no sequence alteration",
  "inframe indel",
  "stop lost",
  "genic upstream transcript variant",
  "initiatior codon variant",
  "inframe insertion",
  "inframe deletion",
  "splice acceptor variant",
  "splice donor variant",
  "5 prime UTR variant",
  "nonsense",
  "non-coding transcript variant",
  "3 prime UTR variant",
  "frameshift variant",
  "intron variant",
  "synonymous variant",
  "missense variant",
  "",
  "initiator codon variant",
] as const;

const url = z.url({ protocol: /^https?$/ });
const filterSchema = z.object({
  significance: z
    .array(z.enum(["BN", "LB", "CF", "PG", "LP", "RF", "OT", "VUS", "UC"]))
    .default([]),
  origin: z.array(z.enum(["GERM", "SOM", "GERMSOM", "NOVO", "UNK"])).default([]),
  variantType: z
    .array(z.enum(["SUBST", "STRUCT", "LOSS", "GAIN", "INS", "INV", "SEQALT", "SEQLEN"]))
    .default([]),
  consequence: z.array(z.enum(consequences)).default([]),
  minLength: z.number().int().min(0).max(999_999_999).nullable().default(null),
  maxLength: z.number().int().min(0).max(999_999_999).nullable().default(null),
});

export const clinVarConfigSchema = z.object({
  dataset: fetchOnChange(clinVarDatasetSchema),
  url: fetchOnChange(url),
  submissionUrl: url.default(submissionUrl),
  showLabels: z.boolean().default(true),
  mergeSpannedItems: z.boolean().default(true),
  rowHeight: rowHeightSchema.default(14),
  filters: filterSchema.prefault({}),
  categories: z.array(z.number().int().min(0).max(5)).default([]),
  minSubmissions: z.number().int().positive().default(1),
  circleScale: z.number().min(0.25).max(2).default(1),
  showCategoryLabels: z.boolean().default(true),
  interpretationHeight: z.number().int().min(11).max(512).default(128),
});

export type ClinVarConfig = z.output<typeof clinVarConfigSchema>;
export type ClinVarDisplay = "dense" | "squish" | "pack" | "full";

export function variantLengthLimits(dataset: ClinVarConfig["dataset"]) {
  return dataset === "clinvarCnv" ? { min: 50, max: 999_999_999 } : { min: 0, max: 49 };
}
