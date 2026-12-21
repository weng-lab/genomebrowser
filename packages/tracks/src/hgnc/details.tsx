import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { TrackTooltip } from "../shared/tooltips";
import {
  hgncGeneFields,
  hgncNames,
  hgncTitle,
  hgncTooltipFields,
  hgncValues,
} from "./presentation";
import type { HgncConfig, HgncFeature } from "./schema";

type Identifier = {
  label: string;
  field: keyof HgncFeature;
  link?: (value: string) => string | undefined;
};

function matchingUrl(pattern: RegExp, base: string, suffix = "") {
  return (value: string) =>
    pattern.test(value) ? `${base}${encodeURIComponent(value)}${suffix}` : undefined;
}

const identifiers: readonly Identifier[] = [
  {
    label: "HGNC ID",
    field: "name",
    link: (value) => {
      const digits = /^(?:HGNC:)?([1-9]\d*)$/i.exec(value)?.[1];
      return digits
        ? `https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:${digits}`
        : undefined;
    },
  },
  {
    label: "Ensembl gene ID",
    field: "ensembl_gene_id",
    link: matchingUrl(
      /^ENSG\d+(?:\.\d+)?$/,
      "https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=",
    ),
  },
  {
    label: "UCSC gene ID",
    field: "ucsc_id",
    link: matchingUrl(
      /^uc[0-9a-z]+(?:\.\d+)?$/i,
      "https://genome.ucsc.edu/cgi-bin/hgGene?db=hg38&hgg_gene=",
    ),
  },
  {
    label: "RefSeq nucleotide accessions",
    field: "refseq_accession",
    link: matchingUrl(
      /^(?:AC|NC|NG|NM|NR|NT|NW|NZ|XM|XR)_[A-Z]*\d+(?:\.\d+)?$/,
      "https://www.ncbi.nlm.nih.gov/nuccore/",
    ),
  },
  {
    label: "UniProt protein accessions",
    field: "uniprot_ids",
    link: matchingUrl(
      /^(?:[OPQ]\d[A-Z0-9]{3}\d|[A-NR-Z]\d(?:[A-Z][A-Z0-9]{2}\d){1,2})(?:-\d+)?$/,
      "https://www.uniprot.org/uniprotkb/",
      "/entry",
    ),
  },
  {
    label: "NCBI Gene ID",
    field: "entrez_id",
    link: matchingUrl(/^[1-9]\d*$/, "https://www.ncbi.nlm.nih.gov/gene/"),
  },
  { label: "MANE Select", field: "mane_select" },
  { label: "Vega", field: "vega_id" },
  { label: "INSDC accessions", field: "ena" },
  { label: "Consensus CDS", field: "ccds_id" },
  {
    label: "PubMed",
    field: "pubmed_id",
    link: matchingUrl(/^[1-9]\d*$/, "https://www.ncbi.nlm.nih.gov/pubmed/"),
  },
  { label: "Mouse Genome Informatics", field: "mgd_id" },
  { label: "Rat Genome Database", field: "rgd_id" },
  { label: "COSMIC", field: "cosmic" },
  { label: "OMIM", field: "omim_id" },
  { label: "miRBase", field: "mirbase" },
  { label: "HomeoDB", field: "homeodb" },
  { label: "snoRNABase", field: "snornabase" },
  { label: "BioParadigms SLC", field: "bioparadigms_slc" },
  { label: "Orphanet", field: "orphanet" },
  { label: "Pseudogene.org", field: "pseudogeneOrg" },
  { label: "HORDE", field: "horde_id" },
  { label: "MEROPS", field: "merops" },
  { label: "IMGT", field: "imgt" },
  { label: "IUPHAR", field: "iuphar" },
  { label: "KZNF Gene Catalog", field: "kznf_gene_catalog" },
  { label: "Mamit-tRNA", field: "mamitTrnadb" },
  { label: "Cell Differentiation Database", field: "cd" },
  { label: "lncRNA Database", field: "lncrnadb" },
  { label: "Enzyme Commission", field: "enzyme_id" },
  { label: "Intermediate Filament Database", field: "intermediate_filament_db" },
  { label: "RNAcentral", field: "rna_central_ids" },
  { label: "LNCipedia", field: "lncipedia" },
  { label: "Genomic tRNA Database", field: "gtrnadb" },
  { label: "Alliance of Genome Resources", field: "agr" },
  { label: "GenCC", field: "gencc" },
];

export function HgncTooltip({ item }: { item: HgncFeature }) {
  return <TrackTooltip title={hgncTitle(item)} rows={hgncTooltipFields(item)} />;
}

function HgncDetailsBody({ item }: { item: HgncFeature }) {
  const names = hgncNames(item);
  const external = identifiers.flatMap(({ label, field, link }) => {
    const value = item[field];
    const values = typeof value === "string" ? [...new Set(hgncValues(value))] : [];
    return values.length ? [{ label, values, link }] : [];
  });

  return (
    <>
      <Stack component="section" spacing={1}>
        <Typography component="h3" variant="subtitle2">
          Gene information
        </Typography>
        <DetailsFields rows={hgncGeneFields(item)} />
      </Stack>
      {names.length > 0 && (
        <Stack component="section" spacing={1}>
          <Typography component="h3" variant="subtitle2">
            Alternative nomenclature
          </Typography>
          <DetailsFields rows={names} />
        </Stack>
      )}
      {external.length > 0 && (
        <Stack component="section" spacing={1}>
          <Typography component="h3" variant="subtitle2">
            External identifiers
          </Typography>
          <Box
            component="dl"
            sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(105px, 1fr) 3fr", gap: 1 }}
          >
            {external.map(({ label, values, link }) => (
              <Box key={label} sx={{ display: "contents" }}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {label}
                </Typography>
                <Typography
                  component="dd"
                  variant="body2"
                  sx={{ m: 0, overflowWrap: "anywhere", display: "flex", gap: 1, flexWrap: "wrap" }}
                >
                  {values.map((value) => {
                    const href = link?.(value);
                    return href ? (
                      <Link key={value} href={href} target="_blank" rel="noopener noreferrer">
                        {value}
                      </Link>
                    ) : (
                      <span key={value}>{value}</span>
                    );
                  })}
                </Typography>
              </Box>
            ))}
          </Box>
        </Stack>
      )}
    </>
  );
}

export const HgncDetails: TrackDetailsComponent<HgncFeature, HgncConfig> = ({ item }) => (
  <FeatureDetailsPane title={hgncTitle(item)}>
    <HgncDetailsBody item={item} />
  </FeatureDetailsPane>
);

export function HgncDialog({ item, onClose }: { item: HgncFeature; onClose: () => void }) {
  return (
    <FeatureDetailsDialog title={hgncTitle(item)} maxWidth="sm" onClose={onClose}>
      <HgncDetailsBody item={item} />
    </FeatureDetailsDialog>
  );
}
