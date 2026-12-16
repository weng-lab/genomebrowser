import type { GenomicRegion } from "../../genomicFile";
import type { ExactRangeMetadata, ExactRangeOptions } from "../httpRange";
import { RequestRangeReader } from "../requestRangeReader";
import type { BufferedRange } from "../requestRangeReader";
import { lookupChromosome } from "./chromosomeTree";
import type { Chromosome } from "./chromosomeTree";
import { readBbiHeader } from "./commonHeader";
import type { BbiHeader, BbiFormat } from "./commonHeader";
import { readBbiDataBlocks } from "./dataBlocks";
import { bootstrapPrimaryRTree, readPrimaryRTreeRoot } from "./regionalIndex";
import type { PrimaryRTreeBootstrap } from "./regionalIndex";
import { readBbiZoomHeaders } from "./zoomHeaders";
import type { BbiZoomHeader } from "./zoomHeaders";

// Keep completed metadata per file. Concurrent reads have independent signals and readers.
export type BbiCache = {
  format: BbiFormat;
  header?: BbiHeader;
  zoomHeaders?: readonly BbiZoomHeader[];
  chromosomeTreePrefix?: BufferedRange;
  chromosomes: Map<string, Chromosome | undefined>;
  indexes: Map<bigint, PrimaryRTreeBootstrap>;
  rangeMetadata: ExactRangeMetadata;
};

export function createBbiCache(format: BbiFormat): BbiCache {
  return { format, chromosomes: new Map(), indexes: new Map(), rangeMetadata: {} };
}

export async function loadHeader(
  url: string,
  cache: BbiCache,
  rangeOptions: ExactRangeOptions,
  reader?: RequestRangeReader,
) {
  rangeOptions.signal?.throwIfAborted();
  if (cache.header) {
    return cache.header;
  }
  const header = await readBbiHeader(url, rangeOptions, reader);
  rangeOptions.signal?.throwIfAborted();
  if (header.format !== cache.format) {
    throw new Error(
      cache.format === "bigBed" ? "Expected a BigBed file" : "Expected a BigWig file",
    );
  }
  cache.header = header;
  return header;
}

// The first regional or metadata read can also cover the chromosome tree and zoom headers.
export async function prepareBbi(url: string, cache: BbiCache, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const rangeOptions = { signal, metadata: cache.rangeMetadata };
  if (cache.header) {
    const requestReader = new RequestRangeReader(url, rangeOptions, cache.chromosomeTreePrefix);
    return { header: cache.header, requestReader, rangeOptions };
  }

  const requestReader = await RequestRangeReader.withPrefix(url, 64n, 2n * 1024n, rangeOptions);
  const header = await loadHeader(url, cache, rangeOptions, requestReader);
  signal?.throwIfAborted();
  // The same prefix can also contain data blocks. Keep only the bytes of the chromosome tree.
  cache.chromosomeTreePrefix ??= requestReader.copyBufferedRange(
    header.chromosomeTreeOffset,
    header.unzoomedDataOffset,
  );
  return { header, requestReader, rangeOptions };
}

export async function loadZoomHeaders(
  url: string,
  cache: BbiCache,
  prepared: Awaited<ReturnType<typeof prepareBbi>>,
) {
  const { header, rangeOptions, requestReader } = prepared;
  rangeOptions.signal?.throwIfAborted();
  if (cache.zoomHeaders) {
    return cache.zoomHeaders;
  }
  const headers = await readBbiZoomHeaders(url, header, rangeOptions, requestReader);
  rangeOptions.signal?.throwIfAborted();
  cache.zoomHeaders = headers;
  return headers;
}

/** Select the primary or zoom index and fetch its blocks. An absent chromosome has no data. */
export async function readBbiRegion(
  url: string,
  cache: BbiCache,
  region: GenomicRegion,
  options: {
    signal?: AbortSignal;
    reductionLevel?: number;
    includeBoundaryInsertions?: boolean;
    maxDataBytes?: number;
  },
) {
  const { signal, reductionLevel, includeBoundaryInsertions, maxDataBytes } = options;
  const prepared = await prepareBbi(url, cache, signal);
  const { header, requestReader, rangeOptions } = prepared;
  let indexOffset = header.unzoomedIndexOffset;
  if (reductionLevel !== undefined) {
    const zoom = (await loadZoomHeaders(url, cache, prepared)).find(
      (h) => h.reductionLevel === reductionLevel,
    );
    if (!zoom) {
      const label = cache.format === "bigBed" ? "BigBed" : "BigWig";
      throw new RangeError(
        `${label} reduction level ${reductionLevel} is not available in this file`,
      );
    }
    indexOffset = zoom.indexOffset;
  }
  signal?.throwIfAborted();
  let chromosome = cache.chromosomes.get(region.chromosome);
  if (!cache.chromosomes.has(region.chromosome)) {
    try {
      chromosome = await lookupChromosome(
        url,
        header,
        region.chromosome,
        rangeOptions,
        requestReader,
      );
    } catch (error) {
      // A valid header can precede a corrupt tree. Let a retry fetch fresh bytes.
      if (!signal?.aborted) {
        cache.chromosomeTreePrefix = undefined;
      }
      throw error;
    }
    signal?.throwIfAborted();
    cache.chromosomes.set(region.chromosome, chromosome);
  }
  if (!chromosome) {
    return undefined;
  }

  let index = cache.indexes.get(indexOffset);
  if (index === undefined) {
    index = await bootstrapPrimaryRTree(url, header, indexOffset, rangeOptions, requestReader);
    signal?.throwIfAborted();
    cache.indexes.set(indexOffset, index);
  }
  if (index.root === undefined && index.tree.itemCount > 0n) {
    const root = await readPrimaryRTreeRoot(url, header, index.tree, rangeOptions, requestReader);
    signal?.throwIfAborted();
    index.root = root;
  }
  const blocks = await readBbiDataBlocks(
    url,
    header,
    index.tree,
    {
      chromosomeId: chromosome.id,
      start: region.start,
      end: region.end,
      includeBoundaryInsertions,
    },
    rangeOptions,
    requestReader,
    index.root,
    maxDataBytes,
  );
  signal?.throwIfAborted();
  return { blocks, header, chromosome };
}
