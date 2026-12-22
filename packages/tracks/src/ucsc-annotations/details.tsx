import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { TrackDetailsComponent, TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { TrackTooltip } from "../shared/tooltips";
import { annotationDetails, annotationLabel, annotationSummary } from "./presentation";
import type { UcscAnnotation, UcscAnnotationConfig } from "./schema";

export const UcscAnnotationTooltip: TrackTooltipComponent<UcscAnnotation, UcscAnnotationConfig> = ({
  item,
  context,
}) => {
  const name = annotationLabel(item);
  const conserved = item.dataset === "phastConsElements100way";
  const summary = annotationSummary(item);
  return (
    <TrackTooltip
      title={conserved ? context.base.title : name}
      rows={conserved ? [{ label: "Feature", value: name }, ...summary] : summary}
    />
  );
};

function UcscAnnotationDetailsBody({ item }: { item: UcscAnnotation }) {
  const fields = <DetailsFields rows={annotationDetails(item)} />;
  if (item.dataset !== "phastConsElements100way") return fields;

  const region = new URL("https://genome.ucsc.edu/cgi-bin/hgTracks");
  region.searchParams.set("db", "hg38");
  region.searchParams.set("position", `${item.chromosome}:${item.start + 1}-${item.end}`);
  region.searchParams.set("cons100way", "pack");
  region.searchParams.set("phastConsElements100way", "pack");
  return (
    <Stack spacing={2}>
      {fields}
      <Typography variant="body2">
        This interval is predicted to be evolutionarily conserved based on a multiple-species
        sequence alignment. The log-odds score measures evidence for conservation. The BED score is
        a transformed value used for visualization.
      </Typography>
      <Stack spacing={0.5}>
        <Link
          href="https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=cons100way"
          target="_blank"
          rel="noopener noreferrer"
        >
          UCSC Conservation documentation
        </Link>
        <Link href={region.href} target="_blank" rel="noopener noreferrer">
          View region in UCSC Genome Browser
        </Link>
      </Stack>
    </Stack>
  );
}

export function UcscAnnotationDialog({
  item,
  onClose,
}: {
  item: UcscAnnotation;
  onClose: () => void;
}) {
  return (
    <FeatureDetailsDialog title={annotationLabel(item)} maxWidth="sm" onClose={onClose}>
      <UcscAnnotationDetailsBody item={item} />
    </FeatureDetailsDialog>
  );
}

export const UcscAnnotationDetails: TrackDetailsComponent<UcscAnnotation, UcscAnnotationConfig> = ({
  item,
}) => (
  <FeatureDetailsPane title={annotationLabel(item)}>
    <UcscAnnotationDetailsBody item={item} />
  </FeatureDetailsPane>
);
