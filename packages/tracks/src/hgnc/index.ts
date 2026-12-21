import { defineTrackModule, type ModuleCreateInput } from "@weng-lab/genomebrowser";
import { HgncDetails, HgncTooltip } from "./details";
import { DenseHgnc, FullHgnc, PackedHgnc, SquishedHgnc } from "./render";
import { hgncConfigSchema, hgncDefaultColor, type HgncFeature } from "./schema";
import { HgncSettings } from "./settings";
import { fetchHgnc } from "./source";

export const hgncModule = defineTrackModule<HgncFeature>()({
  type: "hgnc",
  defaults: { display: "pack", height: 14, color: hgncDefaultColor },
  configSchema: hgncConfigSchema,
  fetch: fetchHgnc,
  render: { dense: DenseHgnc, squish: SquishedHgnc, pack: PackedHgnc, full: FullHgnc },
  settingsComponent: HgncSettings,
  tooltipComponent: HgncTooltip,
  detailsComponent: HgncDetails,
});

export type { HgncConfig, HgncFeature, HgncLabelField, HgncLocusType } from "./schema";
export type HgncCreateInput = ModuleCreateInput<typeof hgncModule>;
export type HgncDisplay = (typeof hgncModule)["displays"][number];
