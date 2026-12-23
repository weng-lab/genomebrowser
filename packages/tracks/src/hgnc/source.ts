import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedMetadata } from "@weng-lab/genomic-reader";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import { hgncFeatureSchema, type HgncConfig, type HgncFeature } from "./schema";

const fields = bigBedFieldNames(hgncFeatureSchema);

export type HgncData = BigBedIntervalData<HgncFeature>;

/** Rejects a file whose columns aren't those of UCSC's HGNC file. */
export function checkHgncLayout(metadata: BigBedMetadata) {
  if (bigBedLayoutMismatch(metadata, 9, fields)) {
    throw new Error("Expected the UCSC HGNC BED9+53 BigBed layout and its AutoSQL fields.");
  }
}

export async function fetchHgnc({
  track: { config },
  demand: { assembly, region, width },
  resources,
  signal,
}: TrackFetchContext<HgncConfig>): Promise<HgncData> {
  if (assembly.id !== "hg38") throw new Error("The HGNC track requires the hg38 assembly.");

  const file = getCachedBigBedFile(resources, config.url, hgncFeatureSchema);
  const metadata = await file.getMetadata({ signal });
  checkHgncLayout(metadata);

  return readBigBedItemsOrSummary(file, metadata, region, width, signal);
}
