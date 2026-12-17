import type { TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { TrackTooltip } from "../shared/tooltips";
import { bigBedFields } from "./fields";
import type { BigBedRow } from "./types";
import type { BigBedConfig } from "./schema";

export function BigBedTooltip<
  Row extends BigBedRow = BigBedRow,
  Config extends BigBedConfig = BigBedConfig,
>({ item }: { item: Row; context: TrackRuntimeContext<Config> }) {
  return <TrackTooltip {...bigBedFields(item)} />;
}
