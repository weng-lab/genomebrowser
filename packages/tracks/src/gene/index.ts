import { defaultRowHeight } from "../shared/layout";
import { configSchema } from "./schema";
import type { ModuleCreateInput } from "@weng-lab/genomebrowser";
import { defineTrackModule } from "@weng-lab/genomebrowser";
import { fetchGene } from "./data/fetch";
import { FullGene, MergedGene, TaggedGene } from "./render/renderers";
import { GeneSettings } from "./settings/GeneSettings";
import { featureFieldDetails, type FeatureDetailsOptions } from "../shared/featureFieldDetails";
import { geneFields } from "./fields";
import { GeneTooltip } from "./tooltip";
import type { GeneInteractionTarget } from "./interactions";
import type { GeneConfig } from "./schema";

/**
 * A gene's, transcript's, or part's details, under the gene's name. `featureLink` adds a button
 * across from the name that opens a page about the gene, such as its SCREEN page.
 */
export function geneDetails(options?: FeatureDetailsOptions<GeneInteractionTarget, GeneConfig>) {
  return featureFieldDetails<GeneInteractionTarget, GeneConfig>(
    (item) => geneFields(item, { full: true }),
    options,
  );
}

export const geneModule = defineTrackModule<GeneInteractionTarget>()({
  type: "gene",
  defaults: { height: defaultRowHeight, color: "#4b9560" },
  configSchema,
  fetch: fetchGene,
  render: { full: FullGene, merged: MergedGene, tagged: TaggedGene },
  settingsComponent: GeneSettings,
  tooltipComponent: GeneTooltip,
  detailsComponent: geneDetails(),
});

export type GeneCreateInput = ModuleCreateInput<typeof geneModule>;
export { checkGeneFiles } from "./check";
export type { GeneData, GeneTranscript, GroupedGene } from "./types";
export type { GeneInteraction, GeneInteractionTarget } from "./interactions";

export { getGeneDatasetsForAssembly, getGeneDatasetTitle } from "./data/datasets";
export type { GeneDataset } from "./data/datasets";

export type GeneDisplay = (typeof geneModule)["displays"][number];
export type { GeneConfig, GeneTagColor } from "./schema";
