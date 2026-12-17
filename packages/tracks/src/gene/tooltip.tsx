import type { TrackTooltipComponent } from "@weng-lab/genomebrowser";
import { TrackTooltip } from "../shared/tooltips";
import { geneFields } from "./fields";
import type { GeneInteractionTarget } from "./interactions";
import type { GeneConfig } from "./schema";

export const GeneTooltip: TrackTooltipComponent<GeneInteractionTarget, GeneConfig> = ({ item }) => (
  <TrackTooltip {...geneFields(item)} />
);
