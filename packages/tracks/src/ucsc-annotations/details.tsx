import type { TrackDetailsComponent } from "@weng-lab/genomebrowser";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { DetailsFields, FeatureDetailsPane } from "../shared/featureDetails";
import { TrackTooltip } from "../shared/tooltips";
import { annotationDetails, annotationLabel, annotationSummary } from "./presentation";
import type { UcscAnnotation, UcscAnnotationConfig } from "./schema";

export function UcscAnnotationTooltip({ item }: { item: UcscAnnotation }) {
  return <TrackTooltip title={annotationLabel(item)} rows={annotationSummary(item)} />;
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
      <DetailsFields rows={annotationDetails(item)} />
    </FeatureDetailsDialog>
  );
}

export const UcscAnnotationDetails: TrackDetailsComponent<UcscAnnotation, UcscAnnotationConfig> = ({
  item,
}) => (
  <FeatureDetailsPane title={annotationLabel(item)}>
    <DetailsFields rows={annotationDetails(item)} />
  </FeatureDetailsPane>
);
