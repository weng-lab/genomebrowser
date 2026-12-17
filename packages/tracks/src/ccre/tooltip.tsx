import type { TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { TrackTooltip } from "../shared/tooltips";
import { ccreFields } from "./fields";
import type { CcreBigBedConfig } from "./schema";
import type { CcreBigBedRow } from "./types";

export function CcreBigBedTooltip({
  item,
}: {
  item: CcreBigBedRow;
  context: TrackRuntimeContext<CcreBigBedConfig>;
}) {
  return <TrackTooltip {...ccreFields(item)} />;
}
