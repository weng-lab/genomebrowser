import { formatGenomicInterval } from "../shared/tooltips";
import { hgncLabelFields, type HgncFeature, type HgncLabelField } from "./schema";

export const hgncLabelNames: Record<HgncLabelField, string> = {
  symbol: "Gene symbol",
  geneName: "Gene name",
  name: "HGNC identifier",
  uniprot_ids: "UniProt protein accession",
  ensembl_gene_id: "Ensembl gene ID",
  ucsc_id: "UCSC gene ID",
  refseq_accession: "RefSeq nucleotide accessions",
};

export function hgncValues(value: string) {
  return value
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part && part !== ".");
}

const field = (label: string, value: string) => ({ label, value: hgncValues(value).join(", ") });
export const hgncTitle = (item: HgncFeature) => item.symbol.trim() || item.name.trim();

export function hgncLabels(item: HgncFeature, selected: ReadonlySet<HgncLabelField>): string[] {
  const label = hgncLabelFields
    .filter((key) => selected.has(key))
    .flatMap((key) => hgncValues(item[key]))
    .join("/");
  if (!label) return [];
  const [symbol] = hgncValues(item.symbol);
  return selected.has("symbol") && symbol && label !== symbol ? [label, symbol] : [label];
}

export function hgncGeneFields(item: HgncFeature) {
  return [
    field("Gene symbol", item.symbol),
    field("Gene name", item.geneName),
    field("HGNC ID", item.name),
    field("Location", formatGenomicInterval(item.start, item.end, item.chromosome)),
    field("Strand", ["+", "-"].includes(item.strand) ? item.strand : ""),
    field("Locus type", item.locus_type),
    field("Locus group", item.locus_group),
  ].filter(({ value }) => value);
}

export function hgncNames(item: HgncFeature) {
  return [
    field("Alias symbols", item.alias_symbol),
    field("Alias names", item.alias_name),
    field("Previous symbols", item.prev_symbol),
    field("Previous names", item.prev_name),
  ].filter(({ value }) => value);
}

export function hgncTooltipFields(item: HgncFeature) {
  return [
    ...hgncGeneFields(item),
    field("Alias symbols", item.alias_symbol),
    field("Previous symbols", item.prev_symbol),
    field("Ensembl gene ID", item.ensembl_gene_id),
  ].flatMap(({ label, value }) =>
    value.length ? [{ label, value: value.length > 80 ? `${value.slice(0, 79)}…` : value }] : [],
  );
}
