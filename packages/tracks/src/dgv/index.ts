import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { DgvDetails, DgvTooltip } from "./details";
import { DenseDgv, FullDgv, PackedDgv, SquishedDgv } from "./render";
import { dgvConfigSchema, type DgvVariant } from "./schema";
import { DgvSettings } from "./settings";
import { fetchDgv } from "./source";

export const dgvModule = defineTrackModule<DgvVariant>()({
  type: "dgv",
  defaults: { height: 14, color: "#555555" },
  configSchema: dgvConfigSchema,
  fetch: fetchDgv,
  render: { pack: PackedDgv, full: FullDgv, squish: SquishedDgv, dense: DenseDgv },
  settingsComponent: DgvSettings,
  tooltipComponent: DgvTooltip,
  detailsComponent: DgvDetails,
});

export type { DgvConfig, DgvVariant } from "./schema";
export type DgvCreateInput = ModuleCreateInput<typeof dgvModule>;
export type DgvDisplay = (typeof dgvModule)["displays"][number];
