import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { GwasDetails, GwasTooltip } from "./details";
import { DenseGwas, FullGwas, PackedGwas, SquishedGwas } from "./render";
import { gwasConfigSchema, type GwasAssociation } from "./schema";
import { GwasSettings } from "./settings";
import { fetchGwas } from "./source";

export const gwasModule = defineTrackModule<GwasAssociation>()({
  type: "gwas",
  defaults: { height: 14, color: "#007000" },
  configSchema: gwasConfigSchema,
  fetch: fetchGwas,
  render: { pack: PackedGwas, full: FullGwas, squish: SquishedGwas, dense: DenseGwas },
  settingsComponent: GwasSettings,
  tooltipComponent: GwasTooltip,
  detailsComponent: GwasDetails,
});

export { checkGwasFiles } from "./source";
export type { GwasAssociation, GwasConfig } from "./schema";
export type GwasCreateInput = ModuleCreateInput<typeof gwasModule>;
export type GwasDisplay = (typeof gwasModule)["displays"][number];
