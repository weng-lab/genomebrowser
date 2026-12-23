import type { TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { formatSignalValue, TrackTooltip } from "../shared/tooltips";
import { SignalTooltip } from "./layered-render";
import type { BigWigPoint } from "./types";
import type { BigWigConfig } from "./schema";
export const BigWigTooltip: TrackTooltipComponent<BigWigPoint, BigWigConfig> = ({
  item,
  context,
}) =>
  "values" in item ? (
    <SignalTooltip item={item} context={context} />
  ) : (
    <TrackTooltip rows={[{ label: "Signal", value: formatSignalValue(item.max) }]} />
  );
