import Link from "@mui/material/Link";
import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import type { TrackTooltipRow } from "../shared/tooltips/trackTooltip";
import type { GwasAssociation, GwasConfig } from "./schema";

function rows(values: Record<string, string | number>): TrackTooltipRow[] {
  return Object.entries(values).flatMap(([label, value]) => {
    const text = String(value).trim();
    return text && !/^(?:NA|NR|N\/A)$/i.test(text) ? [{ label, value: text }] : [];
  });
}

const location = (item: GwasAssociation) => ({
  label: "Location",
  value: formatGenomicInterval(item.start, item.end, item.chromosome),
});

const summary = (item: GwasAssociation) =>
  rows({ Trait: item.trait, "P-value": item.pValue, "Risk allele": item.riskAllele });

export function GwasTooltip({ item }: { item: GwasAssociation }) {
  const values = summary(item).map(({ label, value }) => ({
    label,
    value: value.length > 72 ? `${value.slice(0, 71)}…` : value,
  }));
  return <TrackTooltip title={item.name} rows={[location(item), ...values]} />;
}

/** An association's fields and links, in the track's own dialog or the host's container. */
function GwasDetailsBody({ item }: { item: GwasAssociation }) {
  const details = rows({
    "Risk allele frequency": item.riskAlFreq,
    "P-value description": item.pValueDesc,
    "Odds ratio or beta": item.orOrBeta,
    "95% confidence interval": item.ci95,
    "Reported genes": item.genes,
    "Cytogenetic region": item.region,
    "First author": item.author,
    "Publication date": item.pubDate,
    Journal: item.journal,
    Publication: item.title,
    "Initial sample": item.initSample,
    "Replication sample": item.replSample,
    Platform: item.platform,
    "Copy-number variant": item.cnv === "Y" ? "Yes" : "No",
  });
  const isRsId = /^rs\d+$/.test(item.name);
  return (
    <>
      <DetailsFields rows={[location(item), ...summary(item), ...details]} />
      {isRsId && (
        <Link
          href={`https://www.ebi.ac.uk/gwas/variants/${item.name}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          View variant in GWAS Catalog
        </Link>
      )}
      {item.pubMedID > 0 && (
        <Link
          href={`https://www.ncbi.nlm.nih.gov/pubmed/${item.pubMedID}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {`PubMed ${item.pubMedID}`}
        </Link>
      )}
    </>
  );
}

export function GwasDialog({ item, onClose }: { item: GwasAssociation; onClose: () => void }) {
  return (
    <FeatureDetailsDialog title={item.name} maxWidth="sm" onClose={onClose}>
      <GwasDetailsBody item={item} />
    </FeatureDetailsDialog>
  );
}

/** An association's details in the host's container. */
export const GwasDetails: TrackDetailsComponent<GwasAssociation, GwasConfig> = ({ item }) => (
  <FeatureDetailsPane title={item.name}>
    <GwasDetailsBody item={item} />
  </FeatureDetailsPane>
);
