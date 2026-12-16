import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import type { ClinGenItem } from "./fetch";
import { clinGenDatasets } from "./schema";
import { clinGenAnnotation } from "./presentation";

export function ClinGenTooltip({ item }: { item: ClinGenItem }) {
  const { summary } = clinGenAnnotation(item);
  return (
    <TrackTooltip
      title={item.name}
      titleColor={item.color}
      rows={[locationRow(item), ...summary]}
    />
  );
}

export function ClinGenDetails({ item, onClose }: { item: ClinGenItem; onClose: () => void }) {
  const { summary, details, links } = clinGenAnnotation(item);
  return (
    <FeatureDetailsDialog title={item.name} maxWidth="sm" onClose={onClose}>
      <Typography variant="subtitle2">{clinGenDatasets[item.dataset].title} (hg38)</Typography>
      <Box
        component="dl"
        sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(100px, 1fr) 3fr", gap: 1 }}
      >
        {[locationRow(item), ...summary, ...details].map(({ label, value }) => (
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
      {links.map(({ label, url }) => (
        <Link key={url} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </Link>
      ))}
    </FeatureDetailsDialog>
  );
}

function locationRow(item: ClinGenItem) {
  return { label: "Location", value: formatGenomicInterval(item.start, item.end, item.chromosome) };
}
