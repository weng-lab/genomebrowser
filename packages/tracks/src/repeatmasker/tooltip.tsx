import { TrackTooltip } from "../shared/tooltips";
import { repeatMaskerFields } from "./fields";
import type { RepeatMaskerItem } from "./types";

export function RepeatMaskerTooltip({ item }: { item: RepeatMaskerItem }) {
  return <TrackTooltip {...repeatMaskerFields(item)} />;
}
