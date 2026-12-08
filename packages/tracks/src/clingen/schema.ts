import { fetchOnChange } from "@weng-lab/genomebrowser";
import { z } from "zod";
import { bedSchemas } from "../shared/bedSchemas";
import { rowHeightSchema } from "../shared/layout/rowLayout";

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

const bed9 = bedSchemas.bed9.omit({ color: true });
const rgb = bedSchemas.bed9.shape.color;
const dosagePrefix = bed9.extend({
  reserved: rgb,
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
export const geneDiseaseSchema = bed9.extend({
  itemRgb: rgb,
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
export const cspecSchema = bed9.extend({
  reserved: rgb,
  disease: z.string(),
  panel: z.string(),
  status: z.string(),
});

export const clinGenMaxRowsSchema = z.number().int().min(1).max(10_000);

export const clinGenConfigSchema = z.object({
  dataset: fetchOnChange(clinGenDatasetSchema),
  url: fetchOnChange(z.url({ protocol: /^https?$/ })),
  rowHeight: rowHeightSchema.default(18),
  maxRows: clinGenMaxRowsSchema.default(100),
});
export type ClinGenConfig = z.output<typeof clinGenConfigSchema>;
export type ClinGenDisplay = "dense" | "pack" | "full";
