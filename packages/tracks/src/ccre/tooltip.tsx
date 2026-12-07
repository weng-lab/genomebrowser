import type { TrackRuntimeContext } from "@weng-lab/genomebrowser";
import { formatGenomicInterval } from "../shared/tooltips/trackTooltipFormatters";
import { TrackTooltip } from "../shared/tooltips/trackTooltip";
import type { CcreBigBedConfig } from "./schema";
import type { CcreBigBedRow } from "./types";

export function CcreBigBedTooltip({
  item,
}: {
  item: CcreBigBedRow;
  context: TrackRuntimeContext<CcreBigBedConfig>;
}) {
  return (
    <TrackTooltip
      title={item.name}
      titleColor={item.color}
      rows={[
        { label: "Classification", value: item.ccreClass },
        {
          label: "Location",
          value: formatGenomicInterval(item.start, item.end, item.chromosome),
        },
      ]}
    />
  );
}
