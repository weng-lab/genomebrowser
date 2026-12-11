import { defineTrackModule } from "@weng-lab/genomebrowser";
import type { ModuleCreateInput, TrackSetInput } from "@weng-lab/genomebrowser";
import { ClinVarTooltip } from "./details";
import { fetchClinVar } from "./fetch";
import type { ClinVarItem } from "./fetch";
import { DenseClinVar, FullClinVar, PackedClinVar, SquishClinVar } from "./render";
import { clinVarConfigSchema, clinVarDatasetSchema, clinVarDatasets } from "./schema";
import { ClinVarSettings } from "./settings";

export const clinVarModule = defineTrackModule<ClinVarItem>()({
  type: "clinvar",
  defaults: { height: 14, color: "#000000" },
  configSchema: clinVarConfigSchema,
  fetch: fetchClinVar,
  render: { pack: PackedClinVar, full: FullClinVar, squish: SquishClinVar, dense: DenseClinVar },
  settingsComponent: ClinVarSettings,
  tooltipComponent: ClinVarTooltip,
});

/** Creates the three hg38 ClinVar children and their one parent track set. */
export function createClinVarTrackSet() {
  const tracks = clinVarDatasetSchema.options.map((dataset) => {
    const { title, url } = clinVarDatasets[dataset];
    const display = dataset === "clinvarSubLolly" ? "full" : "pack";
    return clinVarModule.create({
      base: { id: dataset, title, display },
      config: { dataset, url },
    });
  });
  const trackSets: TrackSetInput[] = [
    {
      id: "clinvar",
      title: "ClinVar",
      trackIds: tracks.map((track) => track.base.id),
      allowTrackTransfer: false,
    },
  ];
  return { tracks, trackSets };
}

export type ClinVarCreateInput = ModuleCreateInput<typeof clinVarModule>;
export type { ClinVarConfig, ClinVarDisplay } from "./schema";
export type { ClinVarItem } from "./fetch";
