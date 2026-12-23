import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import { bedSchemas } from "../shared/bedSchemas";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import type { ProblematicRegion, ProblematicRegionsConfig } from "./schema";

export type ProblematicRegionsData = BigBedIntervalData<ProblematicRegion>;

const fields = bigBedFieldNames(bedSchemas.bed4);

export async function fetchProblematicRegions({
  track: { config },
  demand: { assembly, region, width },
  resources,
  signal,
}: TrackFetchContext<ProblematicRegionsConfig>): Promise<ProblematicRegionsData> {
  if (assembly.id !== "hg38") {
    throw new Error("Problematic Regions requires the hg38 assembly.");
  }
  const file = getCachedBigBedFile(resources, config.url, bedSchemas.bed4);
  const metadata = await file.getMetadata({ signal });
  if (bigBedLayoutMismatch(metadata, 4, fields)) {
    throw new Error(`The BigBed layout does not match the UCSC ${config.dataset} BED4 schema.`);
  }
  // Both sources are sparse enough for detail at chromosome scale. Keep the byte and row caps.
  return readBigBedItemsOrSummary(file, metadata, region, width, signal, {
    maxDetailSpan: Infinity,
  });
}
