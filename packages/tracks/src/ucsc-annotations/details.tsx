import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { FeatureDetailsDialog } from "../shared/FeatureDetailsDialog";
import { TrackTooltip } from "../shared/tooltips";
import { annotationDetails, annotationLabel, annotationSummary } from "./presentation";
import type { UcscAnnotation } from "./schema";

export function UcscAnnotationTooltip({ item }: { item: UcscAnnotation }) {
  return <TrackTooltip title={annotationLabel(item)} rows={annotationSummary(item)} />;
}

export function UcscAnnotationDetails({
  item,
  onClose,
}: {
  item: UcscAnnotation;
  onClose: () => void;
}) {
  return (
    <FeatureDetailsDialog title={annotationLabel(item)} maxWidth="sm" onClose={onClose}>
      <Box
        component="dl"
        sx={{ m: 0, display: "grid", gridTemplateColumns: "minmax(120px, 1fr) 3fr", gap: 1 }}
      >
        {annotationDetails(item).map(({ label, value }) => (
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
    </FeatureDetailsDialog>
  );
}
