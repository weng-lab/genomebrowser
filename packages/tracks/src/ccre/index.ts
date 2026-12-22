import { configSchema } from "./schema";
import type { ModuleCreateInput, TrackFetchContext } from "@weng-lab/genomebrowser";
import { defineTrackModule } from "@weng-lab/genomebrowser";
import { readCachedBigBedRows } from "../shared/cachedFiles";
import { DenseBigBed, SquishBigBed } from "../bigbed/render";
import { BigBedSettings } from "../bigbed/settings";
import { bedSchemas } from "../shared/bedSchemas";
import type { CcreBigBedConfig } from "./schema";
import type { CcreBigBedRow } from "./types";
import { featureFieldDetails, type FeatureDetailsOptions } from "../shared/featureFieldDetails";
import { ccreFields } from "./fields";
import { CcreBigBedTooltip } from "./tooltip";

async function fetchCcreBigBed({
  track: { config },
  demand: { region },
  resources,
  signal,
}: TrackFetchContext<CcreBigBedConfig>): Promise<CcreBigBedRow[]> {
  return readCachedBigBedRows(resources, config.url, bedSchemas.ccre, region, signal);
}

/**
 * A cCRE's details: its accession over its classification and location. `featureLink` adds a
 * button across from the accession that opens a page about the cCRE, such as its SCREEN page.
 */
export function ccreBigBedDetails(
  options?: FeatureDetailsOptions<CcreBigBedRow, CcreBigBedConfig>,
) {
  return featureFieldDetails<CcreBigBedRow, CcreBigBedConfig>(ccreFields, options);
}

export const ccreBigBedModule = defineTrackModule<CcreBigBedRow>()({
  type: "ccre-bigbed",
  defaults: { height: 12, color: "#4b9560" },
  configSchema,
  fetch: fetchCcreBigBed,
  render: { dense: DenseBigBed, squish: SquishBigBed },
  settingsComponent: BigBedSettings,
  tooltipComponent: CcreBigBedTooltip,
  detailsComponent: ccreBigBedDetails(),
});

export type CcreBigBedCreateInput = ModuleCreateInput<typeof ccreBigBedModule>;
export { checkCcreBigBedFiles } from "./check";
export type { CcreBigBedRow } from "./types";
export type { CcreBigBedConfig } from "./schema";
