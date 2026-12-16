import { defineTrackModule } from "@weng-lab/genomebrowser";
import type { ModuleCreateInput, TrackSetInput } from "@weng-lab/genomebrowser";
import { DbSnpTooltip } from "./details";
import { fetchDbSnp } from "./fetch";
import type { DbSnpItem } from "./fetch";
import { DenseDbSnp, FullDbSnp, PackedDbSnp, SquishedDbSnp } from "./render";
import { dbSnpConfigSchema, dbSnpDatasets } from "./schema";
import type { DbSnpDisplay } from "./schema";
import { DbSnpSettings } from "./settings";

export const dbSnpModule = defineTrackModule<DbSnpItem>()({
  type: "dbsnp",
  defaults: { height: 16, color: "#000000" },
  configSchema: dbSnpConfigSchema,
  fetch: fetchDbSnp,
  render: { dense: DenseDbSnp, squish: SquishedDbSnp, pack: PackedDbSnp, full: FullDbSnp },
  settingsComponent: DbSnpSettings,
  tooltipComponent: DbSnpTooltip,
});

/** The two hg38 data sources and their browser track set. */
export function createDbSnpTrackSet(display?: DbSnpDisplay) {
  const tracks = (["dbSnp155", "dbSnp155Common"] as const).map((id) => {
    const dataset = dbSnpDatasets[id];
    return dbSnpModule.create({
      base: { id, title: dataset.title, display: display ?? dataset.display },
      config: { dataset: id, url: dataset.url },
    });
  });
  const trackSets: TrackSetInput[] = [
    { id: "dbsnp155", title: "dbSNP 155", trackIds: tracks.map((track) => track.base.id) },
  ];
  return { tracks, trackSets };
}

export type DbSnpCreateInput = ModuleCreateInput<typeof dbSnpModule>;
export type { DbSnpItem } from "./fetch";
export type { DbSnpConfig, DbSnpDisplay } from "./schema";
