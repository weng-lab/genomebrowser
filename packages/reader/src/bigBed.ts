import { z } from "zod";
import type { GenomicFile, GenomicRecord, GenomicRegion, ReadOptions } from "./genomicFile";
import { decodeBigBedBlock, stableSortBigBedRecords } from "./internal/bigBedDecoder";
import {
  createBbiCache,
  loadHeader,
  loadZoomHeaders,
  prepareBbi,
  readBbiRegion,
} from "./internal/bbi/regionRead";
import type { BbiCache } from "./internal/bbi/regionRead";
import { validateHttpUrl, validateRegion } from "./internal/inputValidation";
import type { RequestRangeReader } from "./internal/requestRangeReader";
import { decodeBigWigZoomBlock } from "./internal/bigWigDecoder";
import type { BigWigSummaryRecord } from "./bigWig";

export const bed3Schema = z.object({});

type ProtectedBigBedField = keyof GenomicRecord | "fields";

type HasNoProtectedFields<Schema extends z.ZodObject> =
  Extract<keyof Schema["shape"], ProtectedBigBedField> extends never ? unknown : never;

type HasCompatibleUnknownKeyPolicy<Schema extends z.ZodObject> =
  Schema extends z.ZodObject<z.core.$ZodShape, infer Config>
    ? string extends keyof Config["out"]
      ? Config extends z.core.$catchall<infer Catchall>
        ? Catchall extends z.ZodNever
          ? unknown
          : never
        : never
      : unknown
    : never;

type HasOnlyStringShapeKeys<Schema extends z.ZodObject> =
  Extract<keyof Schema["shape"], symbol> extends never ? unknown : never;

type KnownSchemaOutput<Schema extends z.ZodObject> = Pick<
  z.output<Schema>,
  keyof Schema["shape"] & keyof z.output<Schema>
>;

type AwaitedSchemaOutput<Schema extends z.ZodObject> = keyof Schema["shape"] extends never
  ? Record<never, never>
  : { [Key in keyof KnownSchemaOutput<Schema>]: Awaited<KnownSchemaOutput<Schema>[Key]> };

export type BigBedRecord<Schema extends z.ZodObject> = GenomicRecord &
  AwaitedSchemaOutput<Schema> & { fields: string[] };

/** Column counts a BigBed file declares in its header. */
export type BigBedHeader = {
  /** Columns in each record, including the three coordinate columns. */
  fieldCount: number;
  /** Leading columns that are standard BED fields: the N in `bedN+M`. */
  definedFieldCount: number;
};

export type BigBedSummaryRecord = BigWigSummaryRecord;

export type BigBedMetadata = Readonly<{
  fieldCount: number;
  definedFieldCount: number;
  autoSql: string | undefined;
  zoomLevels: readonly number[];
}>;

export type BigBedReadOptions = ReadOptions & {
  /** Reject a read that would return more overlapping records than this limit. */
  maxRecords?: number;
  /** Reject before fetching primary data blocks if their combined compressed size exceeds this limit. */
  maxDataBytes?: number;
  /** Include zero-length insertions at either query boundary, as UCSC does. */
  includeBoundaryInsertions?: boolean;
};

export interface BigBedFile<Schema extends z.ZodObject> extends GenomicFile<BigBedRecord<Schema>> {
  read(region: GenomicRegion, options?: BigBedReadOptions): Promise<BigBedRecord<Schema>[]>;
  getHeader(options?: ReadOptions): Promise<BigBedHeader>;
  getMetadata(options?: ReadOptions): Promise<BigBedMetadata>;
  readZoomLevel(
    region: GenomicRegion,
    reductionLevel: number,
    options?: ReadOptions,
  ): Promise<BigBedSummaryRecord[]>;
}

export type BigBedFileOptions<Schema extends z.ZodObject> = {
  url: string;
  schema: Schema &
    HasNoProtectedFields<Schema> &
    HasCompatibleUnknownKeyPolicy<Schema> &
    HasOnlyStringShapeKeys<Schema>;
};

const protectedFieldNames = new Set<ProtectedBigBedField>(["chromosome", "start", "end", "fields"]);

type BigBedMetadataCache = BbiCache & { metadata?: BigBedMetadata };

function isArrayIndexPropertyName(name: string): boolean {
  if (!/^(?:0|[1-9]\d*)$/.test(name)) {
    return false;
  }
  return BigInt(name) < 0xffff_ffffn;
}

function validateSchema(schema: unknown): asserts schema is z.ZodObject {
  if (!(schema instanceof z.ZodObject)) {
    throw new TypeError("BigBed schema must be a plain Zod 4 object schema");
  }

  const objectChecks = (schema.def as { checks?: readonly unknown[] }).checks;
  if (objectChecks !== undefined && objectChecks.length > 0) {
    throw new TypeError("BigBed schema must not have object-level refinements");
  }
  const catchall = schema.def.catchall;
  if (catchall !== undefined && !(catchall instanceof z.ZodNever)) {
    throw new TypeError("BigBed schema must use a strip or strict unknown-key policy");
  }
  if (Object.getOwnPropertySymbols(schema.shape).length > 0) {
    throw new TypeError("BigBed schema must use string property names");
  }

  for (const fieldName of Object.keys(schema.shape)) {
    if (protectedFieldNames.has(fieldName as ProtectedBigBedField)) {
      throw new TypeError(`BigBed schema must not declare reserved field ${fieldName}`);
    }
    if (isArrayIndexPropertyName(fieldName)) {
      throw new TypeError(`BigBed schema must not declare integer-index-like field ${fieldName}`);
    }
  }
}

async function readAutoSql(
  offset: bigint,
  reader: RequestRangeReader,
): Promise<string | undefined> {
  if (offset === 0n) {
    return undefined;
  }
  const chunks: number[] = [];
  while (chunks.length < 65_536) {
    const bytes = await reader.readBounded(
      offset + BigInt(chunks.length),
      1n,
      BigInt(Math.min(4096, 65_536 - chunks.length)),
    );
    reader.signal?.throwIfAborted();
    const end = bytes.indexOf(0);
    chunks.push(...bytes.subarray(0, end < 0 ? bytes.length : end));
    if (end >= 0) {
      return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(chunks));
    }
    if (
      reader.resourceSize !== undefined &&
      offset + BigInt(chunks.length) >= reader.resourceSize
    ) {
      break;
    }
  }
  throw new Error("BigBed AutoSQL must be NUL-terminated within 65536 bytes");
}

async function readBigBedMetadata(
  url: string,
  cache: BigBedMetadataCache,
  options?: ReadOptions,
): Promise<BigBedMetadata> {
  options?.signal?.throwIfAborted();
  if (cache.metadata !== undefined) {
    return cache.metadata;
  }
  const prepared = await prepareBbi(url, cache, options?.signal);
  const headers = await loadZoomHeaders(url, cache, prepared);
  const autoSql = await readAutoSql(prepared.header.autoSqlOffset, prepared.requestReader);
  options?.signal?.throwIfAborted();
  cache.metadata = Object.freeze({
    fieldCount: prepared.header.fieldCount,
    definedFieldCount: prepared.header.definedFieldCount,
    autoSql,
    zoomLevels: Object.freeze(headers.map((h) => h.reductionLevel).sort((a, b) => a - b)),
  });
  return cache.metadata;
}

async function readBigBedZoom(
  url: string,
  cache: BigBedMetadataCache,
  region: GenomicRegion,
  reductionLevel: number,
  options?: ReadOptions,
): Promise<BigBedSummaryRecord[]> {
  validateRegion(region);
  if (!Number.isSafeInteger(reductionLevel) || reductionLevel <= 0) {
    throw new RangeError("BigBed reductionLevel must be a positive safe integer");
  }
  const result = await readBbiRegion(url, cache, region, {
    signal: options?.signal,
    reductionLevel,
  });
  if (!result) {
    return [];
  }
  const { blocks, header, chromosome } = result;
  const records: BigBedSummaryRecord[] = [];
  for (const block of blocks) {
    options?.signal?.throwIfAborted();
    records.push(
      ...decodeBigWigZoomBlock(
        block.bytes,
        header.byteOrder,
        chromosome.id,
        region.chromosome,
        region.start,
        region.end,
        options?.signal,
      ),
    );
  }
  options?.signal?.throwIfAborted();
  return stableSortBigBedRecords(records);
}

async function readBigBed<Schema extends z.ZodObject>(
  url: string,
  schema: Schema,
  fieldNames: readonly string[],
  metadataCache: BigBedMetadataCache,
  region: GenomicRegion,
  options?: BigBedReadOptions,
): Promise<BigBedRecord<Schema>[]> {
  validateRegion(region);
  const { includeBoundaryInsertions, maxRecords, maxDataBytes, signal } = options ?? {};
  for (const [key, value] of Object.entries({ maxRecords, maxDataBytes })) {
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
      throw new RangeError(`${key} must be a nonnegative safe integer`);
    }
  }
  const start = includeBoundaryInsertions ? Math.max(0, region.start - 1) : region.start;
  const end = includeBoundaryInsertions ? Math.min(0xffff_ffff, region.end + 1) : region.end;
  const result = await readBbiRegion(
    url,
    metadataCache,
    { ...region, start, end },
    { signal, includeBoundaryInsertions, maxDataBytes },
  );
  if (!result) {
    return [];
  }
  const { blocks, header, chromosome } = result;
  const records: BigBedRecord<Schema>[] = [];
  for (const block of blocks) {
    signal?.throwIfAborted();
    records.push(
      ...(await decodeBigBedBlock(
        block.bytes,
        header.byteOrder,
        chromosome.id,
        region.chromosome,
        region.start,
        region.end,
        schema,
        fieldNames,
        {
          signal,
          includeBoundaryInsertions,
          remainingRecords: maxRecords === undefined ? undefined : maxRecords - records.length,
        },
      )),
    );
    signal?.throwIfAborted();
  }

  signal?.throwIfAborted();
  const sortedRecords = stableSortBigBedRecords(records);
  signal?.throwIfAborted();
  return sortedRecords;
}

export function createBigBedFile<Schema extends z.ZodObject>(
  options: BigBedFileOptions<Schema>,
): BigBedFile<Schema> {
  if (options === null || typeof options !== "object") {
    throw new TypeError("BigBed file options must be an object");
  }
  validateSchema(options.schema);
  const url = validateHttpUrl(options.url);
  const schema = options.schema as Schema;
  const fieldNames = Object.keys(schema.shape);
  const metadataCache: BigBedMetadataCache = createBbiCache("bigBed");

  return {
    async getHeader(readOptions) {
      const signal = readOptions?.signal;
      signal?.throwIfAborted();
      // Reads only the fixed-size header, so checking a file costs one small request.
      const header = await loadHeader(url, metadataCache, {
        signal,
        metadata: metadataCache.rangeMetadata,
      });
      signal?.throwIfAborted();
      return { fieldCount: header.fieldCount, definedFieldCount: header.definedFieldCount };
    },
    getMetadata(options) {
      return readBigBedMetadata(url, metadataCache, options);
    },
    readZoomLevel(region, reductionLevel, options) {
      return readBigBedZoom(url, metadataCache, region, reductionLevel, options);
    },
    read(region, readOptions) {
      return readBigBed(url, schema, fieldNames, metadataCache, region, readOptions);
    },
  };
}
