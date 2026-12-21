import { fetchOnChange } from "@weng-lab/genomebrowser";
import type { BigBedRecord } from "@weng-lab/genomic-reader";
import { z } from "zod";
import { bed9ReservedSchema } from "../shared/bedSchemas";
import { maxRowsSchema, rowHeightSchema } from "../shared/layout";
import { httpUrlSchema } from "../shared/schemas";

export const hgncLabelFields = [
  "symbol",
  "geneName",
  "name",
  "uniprot_ids",
  "ensembl_gene_id",
  "ucsc_id",
  "refseq_accession",
] as const;

// Order and values are from UCSC's filterValues.locus_type setting for HGNC.
export const hgncLocusTypes = [
  "Y RNA",
  "long non-coding RNA",
  "micro RNA",
  "misc RNA",
  "ribosomal RNA",
  "small nuclear RNA",
  "small nucleolar RNA",
  "transfer RNA",
  "vault RNA",
  "T cell receptor gene",
  "T cell receptor pseudogene",
  "complex locus constituent",
  "endogenous retrovirus",
  "gene with protein product",
  "immunoglobulin gene",
  "immunoglobulin pseudogene",
  "pseudogene",
  "readthrough",
  "unknown",
] as const;

export const hgncDefaultColor = "#0d1476";

export const hgncConfigSchema = z.object({
  url: fetchOnChange(httpUrlSchema),
  labels: z.array(z.enum(hgncLabelFields)).default(["symbol"]),
  locusTypes: z.array(z.enum(hgncLocusTypes)).optional(),
  colorMode: z.enum(["source", "track"]).default("source"),
  densityGraph: z.boolean().default(false),
  rowHeight: rowHeightSchema.default(14),
  maxRows: maxRowsSchema.default(100),
});

export type HgncConfig = z.output<typeof hgncConfigSchema>;
export type HgncLabelField = (typeof hgncLabelFields)[number];
export type HgncLocusType = (typeof hgncLocusTypes)[number];

/** A full selection (including one saved explicitly) has no locus type restriction. */
export function hgncLocusTypeFilter(locusTypes: HgncConfig["locusTypes"]) {
  return new Set(locusTypes).size === hgncLocusTypes.length ? undefined : locusTypes;
}

// UCSC hgncBig62, BED9+53. AutoSQL string and lstring fields can be empty.
export const hgncFeatureSchema = bed9ReservedSchema.extend({
  symbol: z.string(),
  geneName: z.string(),
  locus_group: z.string(),
  locus_type: z.string(),
  status: z.string(),
  location: z.string(),
  location_sortable: z.string(),
  alias_symbol: z.string(),
  alias_name: z.string(),
  prev_symbol: z.string(),
  prev_name: z.string(),
  gene_group: z.string(),
  gene_group_id: z.string(),
  date_approved_reserved: z.string(),
  date_symbol_changed: z.string(),
  date_name_changed: z.string(),
  date_modified: z.string(),
  entrez_id: z.string(),
  ensembl_gene_id: z.string(),
  vega_id: z.string(),
  ucsc_id: z.string(),
  ena: z.string(),
  refseq_accession: z.string(),
  ccds_id: z.string(),
  uniprot_ids: z.string(),
  pubmed_id: z.string(),
  mgd_id: z.string(),
  rgd_id: z.string(),
  lsdb: z.string(),
  cosmic: z.string(),
  omim_id: z.string(),
  mirbase: z.string(),
  homeodb: z.string(),
  snornabase: z.string(),
  bioparadigms_slc: z.string(),
  orphanet: z.string(),
  pseudogeneOrg: z.string(),
  horde_id: z.string(),
  merops: z.string(),
  imgt: z.string(),
  iuphar: z.string(),
  kznf_gene_catalog: z.string(),
  mamitTrnadb: z.string(),
  cd: z.string(),
  lncrnadb: z.string(),
  enzyme_id: z.string(),
  intermediate_filament_db: z.string(),
  rna_central_ids: z.string(),
  lncipedia: z.string(),
  gtrnadb: z.string(),
  agr: z.string(),
  mane_select: z.string(),
  gencc: z.string(),
});

export type HgncFeature = BigBedRecord<typeof hgncFeatureSchema>;
