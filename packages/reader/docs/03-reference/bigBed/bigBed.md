# Read BigBed files

Use `createBigBedFile` to read indexed records from a public HTTP(S) BigBed file without downloading
the whole file. The factory uses a Zod schema to name and parse positional columns after BED3.

## Install

Zod 4 is required to define what fields to parse after BED3 fields.

```sh
npm install @weng-lab/genomic-reader@2.0.0 zod@4
```

## Start with BED3

`bed3Schema` works with BED3 and wider BigBed records:

```ts
import { bed3Schema, createBigBedFile } from "@weng-lab/genomic-reader";

const file = createBigBedFile({
  url: "YOUR_URL_HERE",
  schema: bed3Schema,
});

const records = await file.read({
  chromosome: "chr1",
  start: 100_000,
  end: 101_000,
});
```

Each record contains the protected BED3 coordinates and an array of source columns after BED3:

```ts
type Result = {
  chromosome: string;
  start: number;
  end: number;
  fields: string[];
};
```

`fields` preserves column order and empty columns. A BED3 record has `fields: []`.

## Parse positional fields with Zod

Pass a regular `z.object` when you want named, typed properties. Each declared property parser
consumes exactly one post-BED3 source column, following object property declaration order. Property
names do not come from the BigBed file. Any source columns left after the last declared property are
returned in `fields`.

For example, given cCRE-like BED6 rows:

```text
chr1  100000  100250  EH38E000001  750  +
```

declare the three post-BED3 fields in the same order:

```ts
import { createBigBedFile } from "@weng-lab/genomic-reader";
import { z } from "zod";

const ccreSchema = z.object({
  accession: z.string(),
  score: z.coerce.number(),
  strand: z.string(),
});

const file = createBigBedFile({
  url: "YOUR_URL_HERE",
  schema: ccreSchema,
});

const [record] = await file.read({
  chromosome: "chr1",
  start: 100_000,
  end: 100_001,
});
```

The inferred result is flat:

```ts
type Result = {
  chromosome: string;
  start: number;
  end: number;
  accession: string;
  score: number;
  strand: string;
  fields: string[];
};
```

Use the exported `BigBedRecord<typeof ccreSchema>` type when another API needs to name this inferred record shape.

BigBed payload values begin as text. Use `z.coerce.number()` when a numeric source column should
become a number. Regular property-level Zod parsing, coercion, transforms, and asynchronous
transforms or refinements are supported. Properties are parsed sequentially.

Each property parser receives one source string. If a record has fewer source columns than declared
properties, the complete read rejects with a `z.ZodError`; optional properties and defaults do not
make a missing source column optional or invent one. Extra source columns are not unknown object
keys, even with `z.strictObject`; they remain unparsed in `fields`.

The reader owns and protects `chromosome`, `start`, `end`, and `fields`, so a schema cannot declare
those names. It also rejects integer-index-like property names because JavaScript enumerates them
out of declaration order. Use `z.object` with its default stripping behavior, `z.strictObject`, or an
explicit `z.never()` catchall. Loose, passthrough, value-producing catchall, object-level transform,
wrapped, and object-level refined schemas are not supported. These restrictions keep positional
mapping and the inferred output shape consistent.

## Read the column layout

Call `getHeader()` to learn how many columns a file's records have before choosing a schema. It
reads only the file's fixed-size header, so it is also a quick way to confirm that a URL serves a
readable BigBed file:

```ts
import { bed3Schema, createBigBedFile } from "@weng-lab/genomic-reader";

const file = createBigBedFile({
  url: "YOUR_URL_HERE",
  schema: bed3Schema,
});

const { fieldCount, definedFieldCount } = await file.getHeader();
```

`fieldCount` counts every column, including the three coordinate columns. `definedFieldCount` counts
the leading columns that are standard BED fields, the N in `bedN+M`. A file built with
`bedToBigBed -type=bed6+4`, such as an ENCODE narrowPeak file, reports `fieldCount: 10` and
`definedFieldCount: 6`. A schema that declares at most `fieldCount - 3` properties has a source
column for each of them. The counts come from the header as written; `getHeader()` does not decode
records to confirm them.

## Inspect file metadata and read coverage summaries

For the embedded AutoSQL and zoom levels as well, `BigBedFile<Schema>` also provides:

- `getMetadata(options?: ReadOptions): Promise<BigBedMetadata>` returns the header's `fieldCount`, `definedFieldCount`, embedded `autoSql` string (or `undefined`), and sorted `zoomLevels` reduction sizes. The returned object and zoom array are frozen and cached per file object. AutoSQL must terminate within 64 KiB.
- `readZoomLevel(region, reductionLevel, options?): Promise<BigBedSummaryRecord[]>` reads only overlapping blocks from that zoom level's regional index. Pick an existing positive integer reduction from `zoomLevels`; unavailable levels reject. Unknown chromosomes return `[]`.

```ts
const metadata = await file.getMetadata();
console.log(metadata.fieldCount, metadata.definedFieldCount, metadata.autoSql);
const reduction = metadata.zoomLevels.at(-1);
if (reduction !== undefined) {
  const coverage = await file.readZoomLevel(
    { chromosome: "chr1", start: 0, end: 100_000_000 },
    reduction,
  );
}
```

`BigBedSummaryRecord` has `kind: "summary"`, the original genomic interval, `validCount`, `min`, `max`, `sum`, `sumSquares`, and `mean` (`sum / validCount`). It shares the BBI summary structure with `BigWigSummaryRecord`. For BigBed these describe interval coverage and overlapping feature counts, rather than biological signal values. Summaries do not contain individual feature attributes, classes, or strand; use `read` at closer zoom for those. Stored summary bins can extend beyond the queried region and are not clipped by the reader.

Metadata inspection does not automatically choose or replace the caller's positional Zod schema. A specialized track can validate the metadata against its known format before decoding rows. Neither metadata inspection nor zoom reading fetches the full source file. Cancellation uses the same per-call `AbortSignal` contract as `read`.

## Regions, results, and cancellation

Coordinates are zero-based and half-open. A result overlaps a query when its start is before the
query end and its end is after the query start. Records keep their original coordinates; the reader
does not clip or deduplicate them. Because one read targets one chromosome, results are stably
sorted by start and then end; source records with equal coordinates keep their source order.

Unknown chromosomes and valid regions with no overlapping records resolve to `[]`. Invalid
coordinates reject: coordinates must be finite nonnegative integers, and `start` must be less than
`end`.

Pass a native `AbortSignal` to cancel one read:

```ts
import { bed3Schema, createBigBedFile } from "@weng-lab/genomic-reader";

const file = createBigBedFile({
  url: "YOUR_URL_HERE",
  schema: bed3Schema,
});
const controller = new AbortController();

const pendingRecords = file.read(
  { chromosome: "chr1", start: 100_000, end: 101_000 },
  { signal: controller.signal },
);

controller.abort();
await pendingRecords;
```

Abort failures retain the native abort reason. Each signal applies only to its read, including when
the same file object has concurrent reads.

## HTTP server requirements

The URL must be an absolute public `http:` or `https:` URL. Authenticated requests, custom request
headers, and custom `fetch` implementations are not supported.

The host must support exact byte-range requests and return `206 Partial Content`. For browser use,
its CORS policy must allow your application to fetch the file. Exposing `Content-Range` with a
numeric complete file size lets the reader verify returned offsets and traverse the primary index
with fewer requests, so it is recommended:

```http
Access-Control-Allow-Origin: https://your-application.example
Access-Control-Expose-Headers: Content-Range
```

The reader rejects servers or intermediaries that return `200 OK`, return different byte ranges in
an accessible `Content-Range`, return incorrectly sized bodies, or apply transport
`Content-Encoding`. When browser CORS policy hides `Content-Range`, the reader accepts an exact-size
`206` body but cannot independently verify its starting offset. A hidden header or a wildcard (`*`)
complete size remains supported; the reader falls back to smaller exact index requests.

## Lifecycle and failures

Creating a file is synchronous and performs no request. Invalid factory options, URLs, and schemas
throw synchronously before a file is returned. The file's contents are not checked until a file
method is called, and record compatibility not until `read()`.

When `getMetadata()`, `read()`, or `readZoomLevel()` first loads the header, the same request can
cover part or all of the chromosome index. Later reads on that file object reuse those bytes to
look up new chromosomes. Calling `getHeader()` first fetches only the 64-byte header.

Each file object lazily caches its successfully loaded file header, primary and zoom regional-index
headers and roots, embedded schema, zoom levels, and chromosome lookups, including unknown
chromosome names. Every method shares the cached header, and repeated calls on that object reuse
this metadata, while deeper index nodes, data blocks, decoded records, and regional results are
loaded or computed for every read. Failed or aborted metadata loads can be retried. Create a new
file object to refresh metadata if the content at a URL changes.

Ordinary no-data cases return `[]`. Once a file exists, `getHeader()` and `getMetadata()`
asynchronously reject for network and HTTP contract failures, aborts, and files that are not BigBed
files; `getMetadata()` also rejects for malformed AutoSQL. `read()` and `readZoomLevel()` reject for
those same failures and also for invalid regions, binary decode errors, and decompression errors.
`read()` also rejects for Zod parsing failures, and `readZoomLevel()` for unavailable reduction
levels. These failures never become empty or partial results. Responses with an
unusable HTTP status reject with [`HttpStatusError`](../regionalReading/genomicFile.md#httpstatuserror).

Column validation failures reject with `BigBedParseError`, a subclass of `z.ZodError`.
Its `message` identifies the record, one-based BED column number, schema field, and raw value.
For a short record, the message reports the expected and actual column counts instead.
The error's `context` provides these details as fields; see [BigBedParseContext](#bigbedparsecontext).
Zod `issues` include the schema field in `path`, and `cause` preserves the original Zod error.
Other failures propagate unchanged.

Schemas are explicit: the reader neither chooses a schema from column count nor falls back
when validation fails. To choose one from the file, [read the column layout](#read-the-column-layout)
first.

## Factory and file types

All exports on this page are imported from `@weng-lab/genomic-reader`.

### createBigBedFile

```ts
function createBigBedFile<Schema extends z.ZodObject>(
  options: BigBedFileOptions<Schema>,
): BigBedFile<Schema>;
```

### BigBedFileOptions

| Option   | Type                                        | Default  | Description                                                                                             |
| -------- | ------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `url`    | `string`                                    | Required | Absolute HTTP(S) URL of the BigBed file.                                                                |
| `schema` | `Schema` with positional-schema constraints | Required | Zod object whose properties consume post-BED3 columns in declaration order. See the schema rules above. |

The option type excludes protected property names, symbol keys, and incompatible unknown-key policies. Factory validation also checks restrictions that TypeScript cannot fully express, including object-level refinements and integer-index-like property names.

### BigBedFile

```ts
interface BigBedFile<Schema extends z.ZodObject> extends GenomicFile<BigBedRecord<Schema>> {
  read(region: GenomicRegion, options?: BigBedReadOptions): Promise<BigBedRecord<Schema>[]>;
  getHeader(options?: ReadOptions): Promise<BigBedHeader>;
  getMetadata(options?: ReadOptions): Promise<BigBedMetadata>;
  readZoomLevel(
    region: GenomicRegion,
    reductionLevel: number,
    options?: ReadOptions,
  ): Promise<BigBedSummaryRecord[]>;
}
```

Its `read(region, options?)` returns `Promise<BigBedRecord<Schema>[]>`. Use `BigBedFile<typeof schema>` to name a configured reader in application APIs.

`getHeader({ signal }?)` returns the file's [column counts](#bigbedheader), a new object on each call. Its first successful call requests only the 64-byte file header; later calls, and calls after a `read()`, use the cached header without a request. Pre-aborted and in-flight calls reject, including calls served from the cache. Aborting one call does not cancel other callers or prevent retrying.

### BigBedReadOptions

All options are optional. Pass `signal` to cancel the read. Pass `maxRecords` or
`maxDataBytes` to reject oversized queries with a `BigBedReadLimitError`. The
record limit counts overlapping rows, while the byte limit counts compressed
primary data blocks before they are fetched. The error's `resource` is
`"records"` or `"data bytes"`. A rejected read returns no partial data. Call
`readZoomLevel` if the file has an indexed summary suitable for displaying the
region.

Set `includeBoundaryInsertions` to include zero-length records at both boundary
coordinates, as UCSC does for BigBed. Other records use half-open overlap in
either case.

### BigBedHeader

| Field               | Type     | Meaning                                                          |
| ------------------- | -------- | ---------------------------------------------------------------- |
| `fieldCount`        | `number` | Columns in each record, including the three coordinate columns.  |
| `definedFieldCount` | `number` | Leading columns that are standard BED fields: the N in `bedN+M`. |

### BigBedRecord

Each record combines `GenomicRecord`, the awaited output of each declared schema property, and `fields: string[]`. Property transforms determine the returned field types. `fields` contains the remaining unconsumed columns.

### bed3Schema

A Zod object with an empty shape (`z.object({})`). It consumes no post-BED3 columns, leaving them all in `fields`.

### BigBedParseError

```ts
class BigBedParseError extends z.ZodError {
  readonly context: BigBedParseContext;
  constructor(cause: z.ZodError, context: BigBedParseContext);
}
```

Catch this class to inspect positional column failures. It preserves Zod issues, prefixes their paths with the schema field, and sets `cause` to the original Zod error. Its message includes the record coordinates and offending column. Other read failures are not converted into this class.

### BigBedParseContext

| Field             | Type               | Meaning                                                                 |
| ----------------- | ------------------ | ----------------------------------------------------------------------- |
| `region`          | `GenomicRegion`    | Coordinates of the failing record, rather than the requested interval.  |
| `column`          | `number`           | One-based BED column number, including the three coordinate columns.    |
| `field`           | `string`           | Schema property that failed validation.                                 |
| `value`           | `string`, optional | Raw source value; absent when the column is missing.                    |
| `expectedColumns` | `number`           | Three coordinate columns plus the number of declared schema properties. |
| `actualColumns`   | `number`           | Total source column count, including the three coordinate columns.      |

## Related reference

[Shared regional contract](../regionalReading/genomicFile.md) · [BigBed annotations index](README.md) · [All reader APIs](../README.md)
