import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { formatGenomicInterval, TrackTooltip } from "../shared/tooltips";
import type { ClinGenItem } from "./fetch";
import { clinGenDatasets, type ClinGenConfig } from "./schema";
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

/** An annotation's details in the track's own window, for hosts that don't show them. */
export function ClinGenDialog({ item, onClose }: { item: ClinGenItem; onClose: () => void }) {
  return (
    <FeatureDetailsDialog title={item.name} maxWidth="sm" onClose={onClose}>
      <ClinGenDetailsBody item={item} />
    </FeatureDetailsDialog>
  );
}

/** An annotation's details in the host's container. */
export const ClinGenDetails: TrackDetailsComponent<ClinGenItem, ClinGenConfig> = ({ item }) => (
  <FeatureDetailsPane title={item.name} color={item.color}>
    <ClinGenDetailsBody item={item} />
  </FeatureDetailsPane>
);

function ClinGenDetailsBody({ item }: { item: ClinGenItem }) {
  const { summary, details, links } = clinGenAnnotation(item);
  return (
    <>
      <Typography variant="subtitle2">{clinGenDatasets[item.dataset].title} (hg38)</Typography>
      <DetailsFields rows={[locationRow(item), ...summary, ...details]} />
      {links.map(({ label, url }) => (
        <Link key={url} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </Link>
      ))}
    </>
  );
}

function locationRow(item: ClinGenItem) {
  return { label: "Location", value: formatGenomicInterval(item.start, item.end, item.chromosome) };
}
