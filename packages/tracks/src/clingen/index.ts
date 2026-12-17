import {
  defineTrackModule,
  type ModuleCreateInput,
  type TrackSetInput,
} from "@weng-lab/genomebrowser";
import {
  clinGenConfigSchema,
  clinGenDatasets,
  clinGenDatasetSchema,
  type ClinGenDisplay,
} from "./schema";
import { fetchClinGen } from "./fetch";
import { ClinGenDetails, ClinGenTooltip } from "./details";
import { DenseClinGen, PackedClinGen, FullClinGen } from "./render";
import { ClinGenSettings } from "./settings";
import type { ClinGenItem } from "./fetch";

export const clinGenModule = defineTrackModule<ClinGenItem>()({
  type: "clingen",
  defaults: { height: 18, color: "#000000" },
  configSchema: clinGenConfigSchema,
  fetch: fetchClinGen,
  render: { dense: DenseClinGen, pack: PackedClinGen, full: FullClinGen },
  settingsComponent: ClinGenSettings,
  tooltipComponent: ClinGenTooltip,
  detailsComponent: ClinGenDetails,
});

/** A single hg38 set and the four track instances it owns. */
export function createClinGenTrackSet(display: ClinGenDisplay = "dense") {
  const tracks = clinGenDatasetSchema.options.map((id) => {
    const { title, url } = clinGenDatasets[id];
    return clinGenModule.create({ base: { id, title, display }, config: { dataset: id, url } });
  });
  const trackSets: TrackSetInput[] = [
    {
      id: "clingen",
      title: "ClinGen",
      trackIds: tracks.map((track) => track.base.id),
      allowTrackTransfer: false,
    },
  ];
  return { tracks, trackSets };
}

export type ClinGenCreateInput = ModuleCreateInput<typeof clinGenModule>;
export type { ClinGenItem } from "./fetch";
export type { ClinGenConfig, ClinGenDisplay } from "./schema";
