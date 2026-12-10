import type { TrackFetchContext } from "@weng-lab/genomebrowser";
import { BigBedReadLimitError, type BigBedSummaryRecord } from "@weng-lab/genomic-reader";
import { getAutoSqlFieldNames } from "../shared/autoSql";
import { getCachedBigBedFile } from "../shared/cachedFiles";
import { bigDbSnpSchema, hasValidArrayCounts, type DbSnpConfig, type DbSnpVariant } from "./schema";

export type DbSnpItem = DbSnpVariant;
export type DbSnpData =
  | { kind: "variants"; items: DbSnpVariant[]; malformed: number }
  | { kind: "density"; bins: BigBedSummaryRecord[] }
  | { kind: "zoom-in" };

const maxRecords = 4_000;
const maxDataBytes = 4 * 1024 * 1024;
const fieldNames = ["chrom", "chromStart", "chromEnd", ...Object.keys(bigDbSnpSchema.shape)];

export async function fetchDbSnp({
  track: { config },
  demand: { region, width, assembly },
  signal,
  resources,
}: TrackFetchContext<DbSnpConfig>): Promise<DbSnpData> {
  if (assembly.id !== "hg38") throw new Error("UCSC dbSNP 155 tracks require the hg38 assembly.");

  const file = getCachedBigBedFile(resources, config.url, bigDbSnpSchema);
  const { definedFieldCount, fieldCount, autoSql, zoomLevels } = await file.getMetadata({ signal });
  const names = autoSql ? getAutoSqlFieldNames(autoSql) : [];
  if (
    definedFieldCount !== 4 ||
    fieldCount !== fieldNames.length ||
    names.length !== fieldNames.length ||
    names.some((name, i) => name !== fieldNames[i])
  ) {
    throw new Error("Expected the UCSC bigDbSnp BigBed schema (BED4+13).");
  }

  // Bound the requested region, including display overscan, before traversing the primary index.
  const span = region.end - region.start;
  if (span <= config.detailSpan) {
    try {
      const records = await file.read(region, {
        signal,
        maxRecords,
        maxDataBytes,
        includeBoundaryInsertions: true,
      });
      const items = records.filter(hasValidArrayCounts);
      return { kind: "variants", items, malformed: records.length - items.length };
    } catch (error) {
      if (!(error instanceof BigBedReadLimitError)) throw error;
    }
  }

  const reduction = densityReduction(zoomLevels, span, width);
  if (reduction === undefined) return { kind: "zoom-in" };
  return { kind: "density", bins: await file.readZoomLevel(region, reduction, { signal }) };
}

export function densityReduction(levels: readonly number[], span: number, width: number) {
  const targetBins = Math.min(1_024, Math.max(32, Math.floor(width)));
  const minReduction = span / targetBins;
  return levels.filter((level) => level >= minReduction).sort((a, b) => a - b)[0];
}
