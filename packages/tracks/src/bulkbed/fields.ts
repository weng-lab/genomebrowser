import type { TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { bedTooltipRows, formatOptionalBedValue, type TrackTooltipProps } from "../shared/tooltips";
import type { BulkBedConfig } from "./schema";
import type { BulkBedRect } from "./types";

export function bulkBedFields(
  item: BulkBedRect,
  context: TrackRuntimeContext<BulkBedConfig>,
): TrackTooltipProps {
  const title =
    item.datasetName?.trim() ||
    (context.config.datasets.length === 1 ? context.config.datasets[0]?.name.trim() : undefined) ||
    context.base.title;
  const featureName = formatOptionalBedValue(item.name);
  const rows = bedTooltipRows(item);
  if (featureName) rows.unshift({ label: "Feature", value: featureName });
  return { title, rows };
}
