import type { GenomicRegion, TrackResources } from "@weng-lab/genomebrowser";
import {
  BigBedReadLimitError,
  createBigBedFile,
  createBigWigFile,
  createTwoBitFile,
  type BigBedFile,
  type BigBedFileOptions,
  type BigBedMetadata,
  type BigBedRecord,
  type BigBedSummaryRecord,
  type BigWigFile,
  type BigWigRecord,
  type BigWigValueRecord,
  type TwoBitFile,
  type TwoBitRecord,
} from "@weng-lab/genomic-reader";
import type { z } from "zod";

// Resource keys are local to one track, so a fixed key per format is enough;
// individual readers are keyed by source URL inside the stored map.
const BIG_WIG_FILES = "bigwig-files";
const BIG_BED_FILES = "bigbed-files";
const TWO_BIT_FILES = "twobit-files";

/**
 * Reads BigWig records at a resolution suited to the viewport, reusing one
 * file reader per source URL for the lifetime of the track. The reader lives
 * in the track's own resources store; changing a config URL starts a new entry
 * under the new URL.
 */
export async function readCachedBigWigRecords(
  resources: TrackResources,
  url: string,
  region: GenomicRegion,
  width: number,
  signal?: AbortSignal,
): Promise<BigWigRecord[]> {
  const file = getCachedBigWigFile(resources, url);

  const reductionLevel = selectZoomLevel(
    await file.getZoomLevels({ signal }),
    region.end - region.start,
    Math.floor(width),
  );
  if (reductionLevel !== undefined) return file.readZoomLevel(region, reductionLevel, { signal });
  return file.read(region, { signal });
}

function getCachedBigWigFile(resources: TrackResources, url: string) {
  const files = cachedFiles<BigWigFile>(resources, BIG_WIG_FILES);
  let file = files.get(url);
  if (!file) {
    file = createBigWigFile({ url });
    files.set(url, file);
  }
  return file;
}

// Target two samples per pixel, preferring the coarsest level that still fits.
function selectZoomLevel(
  zoomLevels: readonly number[],
  regionWidth: number,
  viewportWidth: number,
): number | undefined {
  const targetReduction = regionWidth / Math.max(1, viewportWidth) / 2;
  let selected: number | undefined;
  for (const zoomLevel of zoomLevels) {
    if (zoomLevel <= targetReduction && (selected === undefined || zoomLevel > selected)) {
      selected = zoomLevel;
    }
  }
  return selected;
}

/**
 * Reads BigBed rows through a validated column schema with the same per-track
 * reader reuse as {@link readCachedBigWigRecords}.
 */
export async function readCachedBigBedRows<Schema extends z.ZodObject>(
  resources: TrackResources,
  url: string,
  schema: BigBedFileOptions<Schema>["schema"],
  region: GenomicRegion,
  signal?: AbortSignal,
): Promise<BigBedRecord<Schema>[]> {
  return getCachedBigBedFile(resources, url, schema).read(region, { signal });
}

/** Reuses a BigBed reader, including its metadata and indexed zoom access. */
export function getCachedBigBedFile<Schema extends z.ZodObject>(
  resources: TrackResources,
  url: string,
  schema: BigBedFileOptions<Schema>["schema"],
) {
  const sources = cachedFiles<Map<z.ZodObject, ReturnType<typeof createBigBedFile<Schema>>>>(
    resources,
    BIG_BED_FILES,
  );
  let files = sources.get(url);
  if (!files) {
    files = new Map();
    sources.set(url, files);
  }
  let file = files.get(schema);
  if (!file) {
    file = createBigBedFile({ url, schema });
    files.set(schema, file);
  }
  return file;
}

/**
 * Read indexed BigBed coverage only. A detail limit rules out a raw read, so
 * use the finest available summary as a fallback, or let the track request a zoom.
 */
export async function readBigBedSummaries(
  file: Pick<BigBedFile<z.ZodObject>, "readZoomLevel">,
  zoomLevels: readonly number[],
  region: GenomicRegion,
  width: number,
  signal?: AbortSignal,
): Promise<BigBedSummaryRecord[] | undefined> {
  const reduction = selectZoomLevel(zoomLevels, region.end - region.start, width) ?? zoomLevels[0];
  if (reduction === undefined) return undefined;
  return file.readZoomLevel(region, reduction, { signal });
}

export type BigBedIntervalSummary =
  | { kind: "summary"; bins: BigBedSummaryRecord[] }
  | { kind: "zoom-in" };

export type BigBedIntervalData<Item> = { kind: "items"; items: Item[] } | BigBedIntervalSummary;

/** Read detail within bounded limits, then use indexed coverage if detail is too large. */
export async function readBigBedItemsOrSummary<Schema extends z.ZodObject>(
  file: BigBedFile<Schema>,
  metadata: BigBedMetadata,
  region: GenomicRegion,
  width: number,
  signal?: AbortSignal,
  { maxDetailSpan = 5_000_000 }: { maxDetailSpan?: number } = {},
): Promise<BigBedIntervalData<BigBedRecord<Schema>>> {
  if (region.end - region.start <= maxDetailSpan) {
    try {
      const items = await file.read(region, {
        signal,
        maxRecords: 4_000,
        maxDataBytes: 8 * 1024 * 1024,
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
    Math.min(1024, width),
    signal,
  );
  return bins ? { kind: "summary", bins } : { kind: "zoom-in" };
}

function cachedFiles<F>(resources: TrackResources, key: string): Map<string, F> {
  const files = resources.get<Map<string, F>>(key) ?? new Map<string, F>();
  resources.set(key, files);
  return files;
}

/**
 * Reads BigWig source values without substituting a zoom summary, for tracks
 * that plot individual bases and cannot use a reduced level.
 */
export async function readCachedBigWigValues(
  resources: TrackResources,
  url: string,
  region: GenomicRegion,
  signal?: AbortSignal,
): Promise<BigWigValueRecord[]> {
  const file = getCachedBigWigFile(resources, url);
  return file.read(region, { signal });
}

/** Reads reference sequence, reusing one 2bit reader per source URL. */
export async function readCachedTwoBitSequence(
  resources: TrackResources,
  url: string,
  region: GenomicRegion,
  signal?: AbortSignal,
): Promise<TwoBitRecord[]> {
  const cached = resources.get<{ url: string; region: GenomicRegion; records: TwoBitRecord[] }>(
    "twobit-sequence",
  );
  if (
    cached &&
    cached.url === url &&
    cached.region.chromosome === region.chromosome &&
    cached.region.start === region.start &&
    cached.region.end === region.end
  )
    return cached.records;
  const files = cachedFiles<TwoBitFile>(resources, TWO_BIT_FILES);
  let file = files.get(url);
  if (!file) {
    file = createTwoBitFile({ url });
    files.set(url, file);
  }
  const records = await file.read(region, { signal });
  if (!signal?.aborted) resources.set("twobit-sequence", { url, region, records });
  return records;
}
