import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { formatGenomicInterval, sourceText, TrackTooltip } from "../shared/tooltips";
import { variantId, variantType } from "./presentation";
import type { DgvVariant } from "./schema";

function summary(item: DgvVariant) {
  return rows({
    "Variant type": variantType(item),
    Location: formatGenomicInterval(item.start, item.end, item.chromosome),
    Size: `${(item.end - item.start).toLocaleString("en-US")} bp`,
  });
}

export function DgvTooltip({ item }: { item: DgvVariant }) {
  return <TrackTooltip title={variantId(item)} rows={summary(item)} />;
}

function rows(values: Record<string, string | number | undefined>) {
  return Object.entries(values).flatMap(([label, value]) => {
    if (value === undefined) return [];
    const text = typeof value === "number" ? value.toLocaleString("en-US") : sourceText(value);
    return text && !/^(?:NA|NR|N\/A|\.)$/i.test(text) ? [{ label, value: text }] : [];
  });
}

export function DgvDetails({ item, onClose }: { item: DgvVariant; onClose: () => void }) {
  const details =
    item.kind === "gold"
      ? rows({
          Studies: item.Studies,
          "Study count": item.num_studies,
          Platforms: item.Platforms,
          Algorithms: item.algorithms,
          "Supporting variant count": item.num_variants,
          "Samples with variant": item.num_samples,
          "Unique samples tested": item.num_unique_samples_tested,
          Frequency: item.Frequency,
          "Population summary": item.PopulationSummary,
        })
      : rows({
          Study: item.reference,
          Method: item.method,
          Platform: item.platform,
          "Merged variant": item.mergedVariants,
          "Study sample size": item.sampleSize,
          "Observed gains": item.observedGains,
          "Observed losses": item.observedLosses,
          "Cohort description": item.cohortDescription,
          "Overlapping genes": item.genes,
        });
  const evidence = rows({
    "Supporting variants": item.kind === "gold" ? item.variants : item.supportingVariants,
    "Sample IDs": item.samples,
  });
  return (
    <FeatureDetailsDialog title={variantId(item)} maxWidth="sm" onClose={onClose}>
      <Box
        component="dl"
        sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(130px, 1fr) 2fr", gap: 1 }}
      >
        {[...summary(item), ...details].map(({ label, value }) => (
          <Box key={label} sx={{ display: "contents" }}>
            <Typography component="dt" variant="body2" color="text.secondary">
              {label}
            </Typography>
            <Typography component="dd" variant="body2" sx={{ m: 0, overflowWrap: "anywhere" }}>
              {value}
            </Typography>
          </Box>
        ))}
      </Box>
      {evidence.map(({ label, value }) => (
        <Box component="details" key={label}>
          <Typography component="summary" variant="body2" sx={{ cursor: "pointer" }}>
            {label}
          </Typography>
          <Typography
            variant="body2"
            sx={{ mt: 1, maxHeight: 180, overflow: "auto", overflowWrap: "anywhere" }}
          >
            {value}
          </Typography>
        </Box>
      ))}
      {item.kind === "standard" && Boolean(item.pubMedId) && (
        <Link
          href={`https://www.ncbi.nlm.nih.gov/pubmed/${item.pubMedId}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          PubMed {item.pubMedId}
        </Link>
      )}
    </FeatureDetailsDialog>
  );
}
