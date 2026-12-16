import type { TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { bedTooltipRows, formatOptionalBedValue, TrackTooltip } from "../shared/tooltips";
import type { BulkBedRect } from "./types";
import type { BulkBedConfig } from "./schema";

export const BulkBedTooltip: TrackTooltipComponent<BulkBedRect, BulkBedConfig> = ({
  item,
  context,
}) => {
  const title =
    item.datasetName?.trim() ||
    (context.config.datasets.length === 1 ? context.config.datasets[0]?.name.trim() : undefined) ||
    context.base.title;
  const featureName = formatOptionalBedValue(item.name);
  const rows = bedTooltipRows(item);
  if (featureName) {
    rows.unshift({ label: "Feature", value: featureName });
  }
  return <TrackTooltip title={title} rows={rows} />;
};
