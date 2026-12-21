import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { ProblematicRegionDetails, ProblematicRegionTooltip } from "./details";
import {
  DenseProblematicRegions,
  FullProblematicRegions,
  PackedProblematicRegions,
  SquishedProblematicRegions,
} from "./render";
import {
  problematicRegionsConfigSchema,
  problematicRegionsDefaults,
  type ProblematicRegion,
} from "./schema";
import { ProblematicRegionsSettings } from "./settings";
import { fetchProblematicRegions } from "./source";

export const problematicRegionsModule = defineTrackModule<ProblematicRegion>()({
  type: "problematic-regions",
  defaults: {
    height: problematicRegionsDefaults.rowHeight,
    color: problematicRegionsDefaults.color,
  },
  configSchema: problematicRegionsConfigSchema,
  fetch: fetchProblematicRegions,
  render: {
    pack: PackedProblematicRegions,
    full: FullProblematicRegions,
    squish: SquishedProblematicRegions,
    dense: DenseProblematicRegions,
  },
  settingsComponent: ProblematicRegionsSettings,
  tooltipComponent: ProblematicRegionTooltip,
  detailsComponent: ProblematicRegionDetails,
});

export type { ProblematicRegion, ProblematicRegionsConfig } from "./schema";
export type ProblematicRegionsCreateInput = ModuleCreateInput<typeof problematicRegionsModule>;
export type ProblematicRegionsDisplay = (typeof problematicRegionsModule)["displays"][number];
