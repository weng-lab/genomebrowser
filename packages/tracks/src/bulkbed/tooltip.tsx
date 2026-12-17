import type { TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { TrackTooltip } from "../shared/tooltips";
import { bulkBedFields } from "./fields";
import type { BulkBedRect } from "./types";
import type { BulkBedConfig } from "./schema";

export const BulkBedTooltip: TrackTooltipComponent<BulkBedRect, BulkBedConfig> = ({
  item,
  context,
}) => <TrackTooltip {...bulkBedFields(item, context)} />;
