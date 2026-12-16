import type { TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { bedTooltipRows, formatOptionalBedValue, TrackTooltip } from "../shared/tooltips";
import type { BigBedRow } from "./types";
import type { BigBedConfig } from "./schema";

export function BigBedTooltip<
  Row extends BigBedRow = BigBedRow,
  Config extends BigBedConfig = BigBedConfig,
>({ item }: { item: Row; context: TrackRuntimeContext<Config> }) {
  return <TrackTooltip title={formatOptionalBedValue(item.name)} rows={bedTooltipRows(item)} />;
}
