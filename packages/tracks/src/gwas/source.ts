import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import {
  BigBedReadLimitError,
  type BigBedMetadata,
  type BigBedSummaryRecord,
} from "@weng-lab/genomic-reader";
import { bigBedFieldNames, bigBedLayoutMismatch } from "../shared/autoSql";
import { bigBedFile, openBigBedFile } from "../shared/bigBedFileChecks";
import { getCachedBigBedFile, readBigBedSummaries } from "../shared/cachedFiles";
import { readTrackFile, TrackFileError, type TrackFileCheckOptions } from "../shared/fileChecks";
import { gwasBedSchema, type GwasAssociation, type GwasConfig } from "./schema";

export type GwasData =
  | { kind: "items"; items: GwasAssociation[] }
  | { kind: "summary"; bins: BigBedSummaryRecord[] }
  | { kind: "zoom-in" };

const fields = bigBedFieldNames(gwasBedSchema);
const maxDetailSpan = 5_000_000;
const maxRecords = 4_000;
const maxDataBytes = 8 * 1024 * 1024;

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

  if (region.end - region.start <= maxDetailSpan) {
    try {
      const items = await file.read(region, {
        signal,
        maxRecords,
        maxDataBytes,
        includeBoundaryInsertions: true,
      });
      return { kind: "items", items };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) throw error;
    }
  }

  const bins = await readBigBedSummaries(
    file,
    metadata.zoomLevels,
    region,
    Math.min(1_024, width),
    signal,
  );
  return bins ? { kind: "summary", bins } : { kind: "zoom-in" };
}
