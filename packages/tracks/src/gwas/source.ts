import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import type { BigBedMetadata } from "@weng-lab/genomic-reader";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import { bigBedFile, openBigBedFile } from "../shared/bigBedFileChecks";
import {
  getCachedBigBedFile,
  readBigBedItemsOrSummary,
  type BigBedIntervalData,
} from "../shared/cachedFiles";
import { readTrackFile, TrackFileError, type TrackFileCheckOptions } from "../shared/fileChecks";
import { gwasBedSchema, type GwasAssociation, type GwasConfig } from "./schema";

export type GwasData = BigBedIntervalData<GwasAssociation>;

const fields = bigBedFieldNames(gwasBedSchema);

function checkLayout(metadata: BigBedMetadata) {
  if (bigBedLayoutMismatch(metadata, 4, fields)) {
    throw new TrackFileError(
      "UNREADABLE",
      bigBedFile.field,
      "Expected the GWAS Catalog BigBed schema (BED4+18) with its AutoSQL fields.",
    );
  }
}

export async function checkGwasFiles(
  { url }: { url: string },
  { signal }: TrackFileCheckOptions = {},
): Promise<{ url: string }> {
  const file = openBigBedFile(url);
  checkLayout(await readTrackFile(bigBedFile, () => file.getMetadata({ signal }), signal));
  return { url };
}

export async function fetchGwas({
  track: { config },
  demand: { region, width, assembly },
  resources,
  signal,
}: TrackFetchContext<GwasConfig>): Promise<GwasData> {
  if (assembly.id !== "hg38") throw new Error("The GWAS Catalog track requires the hg38 assembly.");

  const file = getCachedBigBedFile(resources, config.url, gwasBedSchema);
  const metadata = await file.getMetadata({ signal });
  checkLayout(metadata);

  return readBigBedItemsOrSummary(file, metadata, region, width, signal);
}
