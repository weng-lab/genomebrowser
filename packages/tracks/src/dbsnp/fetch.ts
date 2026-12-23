import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import {
  bed3Schema,
  BigBedReadLimitError,
  type BigBedMetadata,
  type BigBedSummaryRecord,
} from "@weng-lab/genomic-reader";
import { bigBedLayoutMismatch } from "../shared/autoSql";
import { getCachedBigBedFile } from "../shared/cachedFiles";
import {
  dbSnpDatasets,
  dbSnpFieldNames,
  decodeDbSnpRecord,
  type DbSnpConfig,
  type DbSnpVariant,
} from "./schema";

export type DbSnpItem = DbSnpVariant;
export type DbSnpData =
  | { kind: "variants"; items: DbSnpVariant[]; malformed: number }
  | { kind: "density"; bins: BigBedSummaryRecord[] }
  | { kind: "zoom-in" };

const maxRecords = 4_000;
const maxDataBytes = 4 * 1024 * 1024;

/** Rejects a file whose columns aren't those of UCSC's bigDbSnp files. */
export function checkDbSnpLayout(metadata: BigBedMetadata) {
  if (bigBedLayoutMismatch(metadata, 4, dbSnpFieldNames)) {
    throw new Error("Expected the UCSC bigDbSnp BigBed schema (BED4+13).");
  }
}

export async function fetchDbSnp({
  track: { config },
  demand: { region, width, assembly },
  signal,
  resources,
}: TrackFetchContext<DbSnpConfig>): Promise<DbSnpData> {
  if (assembly.id !== "hg38") throw new Error("UCSC dbSNP 155 tracks require the hg38 assembly.");

  const file = getCachedBigBedFile(resources, config.url, bed3Schema);
  const metadata = await file.getMetadata({ signal });
  checkDbSnpLayout(metadata);

  // Bound the requested region, including display overscan, before traversing the primary index.
  const span = region.end - region.start;
  if (span <= (config.detailSpan ?? dbSnpDatasets[config.dataset].detailSpan)) {
    try {
      const records = await file.read(region, {
        signal,
        maxRecords,
        maxDataBytes,
        includeBoundaryInsertions: true,
      });
      const items = records.flatMap((record) => {
        signal?.throwIfAborted();
        const item = decodeDbSnpRecord(record);
        return item ? [item] : [];
      });
      return { kind: "variants", items, malformed: records.length - items.length };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) throw error;
    }
  }

  const reduction = densityReduction(metadata.zoomLevels, span, width);
  if (reduction === undefined) return { kind: "zoom-in" };
  return { kind: "density", bins: await file.readZoomLevel(region, reduction, { signal }) };
}

export function densityReduction(levels: readonly number[], span: number, width: number) {
  const targetBins = Math.min(1_024, Math.max(32, Math.floor(width)));
  const minReduction = span / targetBins;
  return levels.filter((level) => level >= minReduction).sort((a, b) => a - b)[0];
}
