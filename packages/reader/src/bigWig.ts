import type { GenomicFile, GenomicRecord, GenomicRegion, ReadOptions } from "./genomicFile";
import {
  decodeBigWigValueBlock,
  decodeBigWigZoomBlock,
  stableSortBigWigRecords,
} from "./internal/bigWigDecoder";
import {
  createBbiCache,
  loadZoomHeaders,
  prepareBbi,
  readBbiRegion,
} from "./internal/bbi/regionRead";
import type { BbiCache } from "./internal/bbi/regionRead";
import { validateHttpUrl, validateRegion } from "./internal/inputValidation";
import type { ByteOrder } from "./internal/binaryReader";

export type BigWigFileOptions = {
  url: string;
};

export type BigWigValueRecord = GenomicRecord & {
  kind: "value";
  value: number;
};

export type BigWigSummaryRecord = GenomicRecord & {
  kind: "summary";
  validCount: number;
  min: number;
  max: number;
  sum: number;
  sumSquares: number;
  mean: number;
};

export type BigWigRecord = BigWigValueRecord | BigWigSummaryRecord;

export interface BigWigFile extends GenomicFile<BigWigValueRecord> {
  read(region: GenomicRegion, options?: ReadOptions): Promise<BigWigValueRecord[]>;
  readZoomLevel(
    region: GenomicRegion,
    reductionLevel: number,
    options?: ReadOptions,
  ): Promise<BigWigSummaryRecord[]>;
  getZoomLevels(options?: ReadOptions): Promise<readonly number[]>;
}

type BigWigMetadataCache = BbiCache & { zoomLevels?: readonly number[] };

function validateReductionLevel(reductionLevel: number): number {
  if (
    typeof reductionLevel !== "number" ||
    !Number.isFinite(reductionLevel) ||
    !Number.isInteger(reductionLevel)
  ) {
    throw new TypeError("BigWig reductionLevel must be a finite integer");
  }
  if (reductionLevel <= 0) {
    throw new RangeError("BigWig reductionLevel must be greater than zero");
  }
  return reductionLevel;
}

type BlockDecoder<RecordType extends BigWigRecord> = (
  bytes: Uint8Array,
  byteOrder: ByteOrder,
  chromosomeId: number,
  chromosome: string,
  regionStart: number,
  regionEnd: number,
  signal?: AbortSignal,
) => RecordType[];

async function readRecords<RecordType extends BigWigRecord>(
  url: string,
  cache: BigWigMetadataCache,
  region: GenomicRegion,
  zoom: { reductionLevel: number } | undefined,
  decodeBlock: BlockDecoder<RecordType>,
  signal?: AbortSignal,
): Promise<RecordType[]> {
  validateRegion(region);
  signal?.throwIfAborted();

  const result = await readBbiRegion(url, cache, region, {
    signal,
    reductionLevel: zoom?.reductionLevel,
  });
  if (!result) {
    return [];
  }
  const { blocks, header, chromosome } = result;
  const records: RecordType[] = [];
  for (const block of blocks) {
    signal?.throwIfAborted();
    records.push(
      ...decodeBlock(
        block.bytes,
        header.byteOrder,
        chromosome.id,
        region.chromosome,
        region.start,
        region.end,
        signal,
      ),
    );
    signal?.throwIfAborted();
  }

  signal?.throwIfAborted();
  const sortedRecords = stableSortBigWigRecords(records);
  signal?.throwIfAborted();
  return sortedRecords;
}

async function readUnzoomedValues(
  url: string,
  cache: BigWigMetadataCache,
  region: GenomicRegion,
  signal?: AbortSignal,
): Promise<BigWigValueRecord[]> {
  return readRecords(url, cache, region, undefined, decodeBigWigValueBlock, signal);
}

async function readZoomSummaries(
  url: string,
  cache: BigWigMetadataCache,
  region: GenomicRegion,
  reductionLevel: number,
  signal?: AbortSignal,
): Promise<BigWigSummaryRecord[]> {
  validateRegion(region);
  validateReductionLevel(reductionLevel);
  return readRecords(url, cache, region, { reductionLevel }, decodeBigWigZoomBlock, signal);
}

export function createBigWigFile(options: BigWigFileOptions): BigWigFile {
  if (options === null || typeof options !== "object") {
    throw new TypeError("BigWig file options must be an object");
  }
  const url = validateHttpUrl(options.url);
  const cache: BigWigMetadataCache = createBbiCache("bigWig");

  return {
    read(region, readOptions) {
      return readUnzoomedValues(url, cache, region, readOptions?.signal);
    },
    readZoomLevel(region, reductionLevel, readOptions) {
      return readZoomSummaries(url, cache, region, reductionLevel, readOptions?.signal);
    },
    async getZoomLevels(readOptions) {
      const signal = readOptions?.signal;
      signal?.throwIfAborted();
      const prepared = await prepareBbi(url, cache, signal);
      const zoomHeaders = await loadZoomHeaders(url, cache, prepared);
      signal?.throwIfAborted();

      if (cache.zoomLevels === undefined) {
        cache.zoomLevels = Object.freeze(
          zoomHeaders
            .map(({ reductionLevel }) => reductionLevel)
            .sort((left, right) => left - right),
        );
      }
      return cache.zoomLevels;
    },
  };
}
