import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { httpUrlSchema } from "../shared/schemas";
import { bed9ReservedSchema, bedSchemas } from "../shared/bedSchemas";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";

const source = "https://hgdownload.soe.ucsc.edu/gbdb/hg38/bbi/clinGen";
export const clinGenDatasetSchema = z.enum([
  "clinGenHaplo",
  "clinGenTriplo",
  "clinGenGeneDisease",
  "clinGenCspec",
]);
export const clinGenDatasets = {
  clinGenHaplo: { title: "ClinGen Haploinsufficiency", url: `${source}/clinGenHaplo.bb` },
  clinGenTriplo: { title: "ClinGen Triplosensitivity", url: `${source}/clinGenTriplo.bb` },
  clinGenGeneDisease: {
    title: "ClinGen Gene\u2013Disease Validity",
    url: `${source}/clinGenGeneDisease.bb`,
  },
  clinGenCspec: { title: "ClinGen VCEP Specifications", url: `${source}/clinGenCspec.bb` },
} satisfies Record<z.infer<typeof clinGenDatasetSchema>, { title: string; url: string }>;

const dosagePrefix = bed9ReservedSchema.extend({
  url: z.string(),
  geneSymbol: z.string(),
  geneId: z.string(),
  cytoBand: z.string(),
  dateLastEvaluated: z.string(),
  _omimID: z.string(),
  _omimDesc: z.string(),
});
const dosageSuffix = {
  PMID1: z.string(),
  PMID2: z.string(),
  PMID3: z.string(),
  PMID4: z.string(),
  PMID5: z.string(),
  PMID6: z.string(),
  _mouseOver: z.string(),
  mondoID: z.string(),
};

export const haploSchema = dosagePrefix.extend({
  haploScore: z.string(),
  haploDescription: z.string(),
  ...dosageSuffix,
});
export const triploSchema = dosagePrefix.extend({
  triploScore: z.string(),
  triploDescription: z.string(),
  ...dosageSuffix,
});
export const geneDiseaseSchema = bedSchemas.bed9.omit({ color: true }).extend({
  itemRgb: bedSchemas.bed9.shape.color,
  geneSymbol: z.string(),
  HGNCid: z.string(),
  MONDOid: z.string(),
  Inheritance: z.string(),
  SOPversion: z.string(),
  Classification: z.string(),
  ClinGenURL: z.string(),
  DateCurated: z.string(),
  Mouseover: z.string(),
});
export const cspecSchema = bed9ReservedSchema.extend({
  disease: z.string(),
  panel: z.string(),
  status: z.string(),
});

export const clinGenConfigSchema = z.object({
  dataset: fetchOnChange(clinGenDatasetSchema),
  url: fetchOnChange(httpUrlSchema),
  rowHeight: rowHeightSchema.default(18),
  maxRows: maxRowsSchema.default(100),
});
export type ClinGenConfig = z.output<typeof clinGenConfigSchema>;
export type ClinGenDisplay = "dense" | "pack" | "full";
