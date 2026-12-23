import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { GnomadDetails, GnomadTooltip } from "./details";
import { DenseGnomad, FullGnomad, PackedGnomad, SquishedGnomad } from "./render";
import { gnomadConfigSchema, type GnomadItem } from "./schema";
import { GnomadSettings } from "./settings";
import { fetchGnomad } from "./source";

export const gnomadModule = defineTrackModule<GnomadItem>()({
  type: "gnomad",
  defaults: { display: "pack", height: 14, color: "#555555" },
  configSchema: gnomadConfigSchema,
  fetch: fetchGnomad,
  render: { pack: PackedGnomad, full: FullGnomad, squish: SquishedGnomad, dense: DenseGnomad },
  settingsComponent: GnomadSettings,
  tooltipComponent: GnomadTooltip,
  detailsComponent: GnomadDetails,
});

export { gnomadDatasetUrls } from "./schema";
export type { GnomadConfig, GnomadDataset, GnomadItem } from "./schema";
export type GnomadCreateInput = ModuleCreateInput<typeof gnomadModule>;
export type GnomadDisplay = (typeof gnomadModule)["displays"][number];
