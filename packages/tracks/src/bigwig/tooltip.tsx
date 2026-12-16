import type { TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { formatSignalValue, TrackTooltip } from "../shared/tooltips";
import type { SignalPoint } from "../shared/signal";
import type { BigWigConfig } from "./schema";
export const BigWigTooltip: TrackTooltipComponent<SignalPoint, BigWigConfig> = ({ item }) => (
  <TrackTooltip rows={[{ label: "Signal", value: formatSignalValue(item.max) }]} />
);
