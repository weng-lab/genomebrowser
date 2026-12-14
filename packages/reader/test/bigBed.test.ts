import { readFile } from "node:fs/promises";
import { afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import {
  BigBedReadLimitError,
  bed3Schema,
  createBigBedFile,
  type GenomicFile,
  type GenomicRecord,
} from "../src/lib";
import { parseBbiHeader } from "../src/internal/bbi/commonHeader";

const url = "https://example.test/basic.bb";
let fixture: Uint8Array;
let uncompressedFixture: Uint8Array;
let sourceRecords: Array<GenomicRecord & { fields: string[] }>;

beforeAll(async () => {
  const [compressedBytes, uncompressedBytes, bedSource] = await Promise.all([
    readFile(new URL("./fixtures/bigbed/basic.bb", import.meta.url)),
    readFile(new URL("./fixtures/bigbed/basic-unc.bb", import.meta.url)),
    readFile(new URL("./fixtures/bigbed/basic.bed", import.meta.url), "utf8"),
  ]);
  fixture = compressedBytes;
  uncompressedFixture = uncompressedBytes;
  sourceRecords = bedSource
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const [chromosome, start, end, ...fields] = line.split("\t");
      return { chromosome: chromosome, start: Number(start), end: Number(end), fields };
    });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function installFixtureFetch(bytes = fixture): ReturnType<typeof vi.fn<typeof fetch>> {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation((_input, init) => {
    const range = new Headers(init?.headers).get("Range");
    const match = /^bytes=(\d+)-(\d+)$/.exec(range ?? "");
    if (match === null) throw new Error(`Unexpected Range header: ${range}`);
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end >= bytes.byteLength) {
      throw new Error(`Unexpected byte request: ${range}`);
    }
    const body = bytes.slice(start, end + 1);
    return Promise.resolve(
      new Response(body, {
        status: 206,
        headers: { "Content-Range": `bytes ${start}-${end}/${bytes.byteLength}` },
      }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function requestedRanges(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>): string[] {
  return fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers).get("Range") ?? "");
}

describe("createBigBedFile", () => {
  it("rejects oversized reads without poisoning subsequent regional reads", async () => {
    installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });
    const region = { chromosome: "chr1", start: 0, end: 100 };
    await expect(file.read(region, { maxDataBytes: 0 })).rejects.toMatchObject({
      resource: "data bytes",
    });
    await expect(file.read(region, { maxRecords: 1 })).rejects.toBeInstanceOf(BigBedReadLimitError);
    await expect(file.read(region, { maxRecords: 6 })).resolves.toHaveLength(6);
  });

  it("includes boundary insertions when requested without including adjacent intervals", async () => {
    const bytes = await readFile(new URL("./fixtures/bigbed/insertions.bb", import.meta.url));
    installFixtureFetch(new Uint8Array(bytes));
    const file = createBigBedFile({ url, schema: bed3Schema });
    const region = { chromosome: "chr1", start: 0, end: 10 };
    const records = await file.read(region, { includeBoundaryInsertions: true });
    expect(records.map(({ start, end }) => [start, end])).toEqual([
      [0, 0],
      [9, 10],
      [10, 10],
    ]);
    const regular = await file.read(region);
    expect(regular.map(({ start, end }) => [start, end])).toEqual([[9, 10]]);
  });

  it("reuses the chromosome tree from getMetadata while fetching each data block", async () => {
    for (const bytes of [fixture, uncompressedFixture]) {
      const fetchMock = installFixtureFetch(bytes);
      const file = createBigBedFile({ url, schema: bed3Schema });
      const controller = new AbortController();
      await file.getMetadata({ signal: controller.signal });
      controller.abort();
      await expect(file.read({ chromosome: "chrM", start: 0, end: 10 })).resolves.toEqual([]);
      expect(requestedRanges(fetchMock)).toEqual(["bytes=0-2047"]);

      fetchMock.mockClear();
      const records = [
        ...(await file.read({ chromosome: "chr1", start: 0, end: 100 })),
        ...(await file.read({ chromosome: "chr2", start: 0, end: 80 })),
      ];
      expect(records).toEqual(sourceRecords);
      // Both data blocks fit in the header request. Each read must still fetch its block,
      // and the first read also loads the regional index.
      expect(fetchMock).toHaveBeenCalledTimes(3);
    }
  });

  it("returns the committed BED source records from compressed and uncompressed fixtures", async () => {
    expect(parseBbiHeader(fixture).uncompressBufferSize).toBeGreaterThan(0);
    expect(parseBbiHeader(uncompressedFixture).uncompressBufferSize).toBe(0);

    const observed: Array<Array<GenomicRecord & { fields: string[] }>> = [];

    for (const bytes of [fixture, uncompressedFixture]) {
      installFixtureFetch(bytes);
      const file = createBigBedFile({ url, schema: bed3Schema });
      observed.push([
        ...(await file.read({ chromosome: "chr1", start: 0, end: 100 })),
        ...(await file.read({ chromosome: "chr2", start: 0, end: 80 })),
      ]);
    }

    expect(observed).toEqual([sourceRecords, sourceRecords]);
  });

  it("reads the committed BED6 fixture through the schema-inferred public API", async () => {
    const fetchMock = installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });
    expectTypeOf(file).toMatchTypeOf<GenomicFile<GenomicRecord & { fields: string[] }>>();
    expect(fetchMock).not.toHaveBeenCalled();

    await expect(file.read({ chromosome: "chr1", start: 0, end: 100 })).resolves.toEqual([
      { chromosome: "chr1", start: 10, end: 20, fields: ["alpha", "100", "+"] },
      { chromosome: "chr1", start: 20, end: 30, fields: ["boundary", "200", "-"] },
      { chromosome: "chr1", start: 25, end: 40, fields: ["overlap", "300", "+"] },
      { chromosome: "chr1", start: 25, end: 40, fields: ["duplicate-key", "350", "-"] },
      { chromosome: "chr1", start: 25, end: 40, fields: ["duplicate-key", "350", "-"] },
      { chromosome: "chr1", start: 90, end: 100, fields: ["chromosome-end", "400", "."] },
    ]);
    await expect(file.read({ chromosome: "chr1", start: 20, end: 25 })).resolves.toEqual([
      { chromosome: "chr1", start: 20, end: 30, fields: ["boundary", "200", "-"] },
    ]);
    await expect(file.read({ chromosome: "chr2", start: 0, end: 100 })).resolves.toEqual([
      { chromosome: "chr2", start: 0, end: 10, fields: ["chromosome-start", "500", "-"] },
      {
        chromosome: "chr2",
        start: 40,
        end: 60,
        fields: ["second-chromosome", "600", "+"],
      },
    ]);
    await expect(file.read({ chromosome: "missing", start: 0, end: 100 })).resolves.toEqual([]);
    await expect(file.read({ chromosome: "chr1", start: 40, end: 90 })).resolves.toEqual([]);
  });

  it("reports the column counts the header declares", async () => {
    const fetchMock = installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });
    await expect(file.getHeader()).resolves.toEqual({
      fieldCount: 6,
      definedFieldCount: 6,
    });
    expect(requestedRanges(fetchMock)).toEqual(["bytes=0-63"]);
    await expect(file.read({ chromosome: "chr1", start: 10, end: 20 })).resolves.toHaveLength(1);

    // The same records declared as bed3+3. definedFieldCount is the 16-bit value at
    // byte 34 of the BBI header (UCSC bbiFile.h).
    const bed3Plus3 = fixture.slice();
    new DataView(bed3Plus3.buffer, bed3Plus3.byteOffset, bed3Plus3.byteLength).setUint16(
      34,
      3,
      true,
    );
    installFixtureFetch(bed3Plus3);
    await expect(createBigBedFile({ url, schema: bed3Schema }).getHeader()).resolves.toEqual({
      fieldCount: 6,
      definedFieldCount: 3,
    });
  });

  it("does not bootstrap an index for an unknown chromosome", async () => {
    const fetchMock = installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });

    await expect(file.read({ chromosome: "missing", start: 0, end: 10 })).resolves.toEqual([]);
    expect(requestedRanges(fetchMock)).toEqual(["bytes=0-2047"]);
  });

  it("caches immutable file metadata and the primary root while repeating data reads", async () => {
    const fetchMock = installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });
    const region = { chromosome: "chr1", start: 10, end: 20 };
    const header = parseBbiHeader(fixture);
    const indexOffset = header.unzoomedIndexOffset;
    const rootOffset = indexOffset + 48n;
    const indexView = new DataView(fixture.buffer, fixture.byteOffset + Number(indexOffset), 48);
    const blockSize = indexView.getUint32(4, header.byteOrder === "little-endian");
    const maximumRootLength = 4n + BigInt(blockSize) * 32n;
    const initialRootLength = maximumRootLength < 4096n ? maximumRootLength : 4096n;
    const maximumRootEnd = rootOffset + initialRootLength - 1n;
    const rootEnd =
      maximumRootEnd < BigInt(fixture.byteLength)
        ? maximumRootEnd
        : BigInt(fixture.byteLength) - 1n;
    const rootRange = `bytes=${rootOffset}-${rootEnd}`;
    const prefixRange = "bytes=0-2047";

    const firstResult = await file.read(region);
    const firstReadRanges = requestedRanges(fetchMock);
    expect(firstReadRanges).toEqual([prefixRange]);

    fetchMock.mockClear();
    const secondResult = await file.read(region);
    const warmQueryRanges = requestedRanges(fetchMock);
    expect(secondResult).toEqual(firstResult);
    expect(warmQueryRanges.length).toBeGreaterThan(0);
    expect(warmQueryRanges).not.toContain(rootRange);
    expect(warmQueryRanges).not.toContain(prefixRange);

    fetchMock.mockClear();
    await file.read(region);
    expect(requestedRanges(fetchMock)).toEqual(warmQueryRanges);

    fetchMock.mockClear();
    const firstChr2Result = await file.read({ chromosome: "chr2", start: 0, end: 10 });
    const firstChr2Ranges = requestedRanges(fetchMock);
    expect(firstChr2Ranges).not.toContain(prefixRange);
    expect(firstChr2Ranges).not.toContain(rootRange);

    fetchMock.mockClear();
    const secondChr2Result = await file.read({ chromosome: "chr2", start: 0, end: 10 });
    expect(secondChr2Result).toEqual(firstChr2Result);
    const secondChr2Ranges = requestedRanges(fetchMock);
    expect(secondChr2Ranges).toEqual(firstChr2Ranges);
    expect(secondChr2Ranges).not.toContain(rootRange);

    fetchMock.mockClear();
    const separateFile = createBigBedFile({ url, schema: bed3Schema });
    await separateFile.read(region);
    const separateFileRanges = requestedRanges(fetchMock);
    expect(separateFileRanges).toEqual(firstReadRanges);
  });

  it("retries failed and aborted primary R-tree header loads", async () => {
    const fetchMock = installFixtureFetch();
    const implementation = fetchMock.getMockImplementation()!;
    const indexOffset = parseBbiHeader(fixture).unzoomedIndexOffset;
    const prefixRange = "bytes=0-2047";
    const indexRange = `bytes=${indexOffset}-${indexOffset + 2047n}`;
    const region = { chromosome: "chr1", start: 10, end: 20 };
    const indexFailure = new Error("transient primary R-tree header failure");
    let failIndex = true;
    fetchMock.mockImplementation((input, init) => {
      const range = new Headers(init?.headers).get("Range");
      if (range === prefixRange) {
        return Promise.resolve(
          new Response(fixture.slice(0, Number(indexOffset)), {
            status: 206,
            headers: { "Content-Range": `bytes 0-${indexOffset - 1n}/${fixture.byteLength}` },
          }),
        );
      }
      if (range === indexRange && failIndex) {
        failIndex = false;
        return Promise.reject(indexFailure);
      }
      return implementation(input, init);
    });
    const failureRetryFile = createBigBedFile({ url, schema: bed3Schema });

    await expect(failureRetryFile.read(region)).rejects.toBe(indexFailure);
    const failureRetryResult = await failureRetryFile.read(region);
    const failureRetryRanges = requestedRanges(fetchMock);
    expect(failureRetryRanges.filter((range) => range === indexRange)).toHaveLength(2);
    expect(failureRetryRanges.filter((range) => range === prefixRange)).toHaveLength(1);
    const successfulRetryRanges = failureRetryRanges.slice(
      failureRetryRanges.lastIndexOf(indexRange),
    );

    fetchMock.mockClear();
    await expect(failureRetryFile.read(region)).resolves.toEqual(failureRetryResult);
    expect(requestedRanges(fetchMock)).toEqual(successfulRetryRanges.slice(1));

    fetchMock.mockClear();
    const controller = new AbortController();
    const reason = new DOMException("cancelled after primary R-tree header fetch", "AbortError");
    fetchMock.mockImplementation((input, init) => {
      const range = new Headers(init?.headers).get("Range");
      if (range === prefixRange) {
        return Promise.resolve(
          new Response(fixture.slice(0, Number(indexOffset)), {
            status: 206,
            headers: { "Content-Range": `bytes 0-${indexOffset - 1n}/${fixture.byteLength}` },
          }),
        );
      }
      if (range === indexRange) controller.abort(reason);
      return implementation(input, init);
    });
    const cancellationRetryFile = createBigBedFile({ url, schema: bed3Schema });

    await expect(cancellationRetryFile.read(region, { signal: controller.signal })).rejects.toBe(
      reason,
    );
    expect(requestedRanges(fetchMock)).toContain(indexRange);

    fetchMock.mockClear();
    fetchMock.mockImplementation(implementation);
    const cancellationRetryResult = await cancellationRetryFile.read(region);
    const cancellationRetryRanges = requestedRanges(fetchMock);
    expect(cancellationRetryRanges[0]).toBe(indexRange);

    fetchMock.mockClear();
    await expect(cancellationRetryFile.read(region)).resolves.toEqual(cancellationRetryResult);
    expect(requestedRanges(fetchMock)).toEqual(cancellationRetryRanges.slice(1));
  });

  it("retries metadata loads after failures and mid-load cancellation", async () => {
    const fetchMock = installFixtureFetch();
    const implementation = fetchMock.getMockImplementation()!;
    const headerFailure = new Error("transient header failure");
    fetchMock.mockRejectedValueOnce(headerFailure);
    const headerRetryFile = createBigBedFile({ url, schema: bed3Schema });

    await expect(headerRetryFile.read({ chromosome: "chr1", start: 10, end: 20 })).rejects.toBe(
      headerFailure,
    );
    await expect(
      headerRetryFile.read({ chromosome: "chr1", start: 10, end: 20 }),
    ).resolves.toHaveLength(1);
    expect(requestedRanges(fetchMock).filter((range) => range === "bytes=0-2047")).toHaveLength(2);

    fetchMock.mockClear();
    fetchMock.mockImplementation(implementation);
    const chromosomeTreeOffset = parseBbiHeader(fixture).chromosomeTreeOffset;
    let failChromosome = true;
    fetchMock.mockImplementation((input, init) => {
      const range = new Headers(init?.headers).get("Range");
      if (range === "bytes=0-2047") {
        return Promise.resolve(
          new Response(fixture.slice(0, Number(chromosomeTreeOffset)), {
            status: 206,
            headers: {
              "Content-Range": `bytes 0-${chromosomeTreeOffset - 1n}/${fixture.byteLength}`,
            },
          }),
        );
      }
      if (
        range === `bytes=${chromosomeTreeOffset}-${chromosomeTreeOffset + 31n}` &&
        failChromosome
      ) {
        failChromosome = false;
        return Promise.reject(new Error("transient chromosome failure"));
      }
      return implementation(input, init);
    });
    const chromosomeRetryFile = createBigBedFile({ url, schema: bed3Schema });
    await expect(
      chromosomeRetryFile.read({ chromosome: "chr1", start: 10, end: 20 }),
    ).rejects.toThrow("transient chromosome failure");
    const failedChromosomeRanges = requestedRanges(fetchMock);
    expect(failedChromosomeRanges).toHaveLength(2);

    fetchMock.mockClear();
    await expect(
      chromosomeRetryFile.read({ chromosome: "chr1", start: 10, end: 20 }),
    ).resolves.toHaveLength(1);
    expect(requestedRanges(fetchMock)[0]).toBe(failedChromosomeRanges[1]);
    expect(requestedRanges(fetchMock)).not.toContain("bytes=0-2047");

    fetchMock.mockClear();
    const controller = new AbortController();
    const reason = new DOMException("cancelled while loading metadata", "AbortError");
    const cancellationRetryFile = createBigBedFile({ url, schema: bed3Schema });
    const cancelledRead = cancellationRetryFile.read(
      { chromosome: "chr1", start: 10, end: 20 },
      { signal: controller.signal },
    );
    controller.abort(reason);
    await expect(cancelledRead).rejects.toBe(reason);

    fetchMock.mockClear();
    await expect(
      cancellationRetryFile.read({ chromosome: "chr1", start: 10, end: 20 }),
    ).resolves.toHaveLength(1);
    expect(requestedRanges(fetchMock)[0]).toBe("bytes=0-2047");
  });

  // Each row is a moment in a browsing session. A file object sends fewer requests as it
  // caches more, so between them the rows cancel the stale read while it loads the header,
  // looks up its chromosome, loads the region index, and reads data, beside a read of the
  // same or another chromosome. Reading a chromosome the file lacks caches the header but
  // not the index, as on a first read of a file too large for its index to fit in the
  // header request.
  it.each([
    { moment: "on a new file", earlierChromosome: undefined, currentChromosome: "chr1" },
    {
      moment: "after a chromosome the file lacks, beside another chromosome",
      earlierChromosome: "chrM",
      currentChromosome: "chr2",
    },
    {
      moment: "after a chromosome the file lacks, beside the same chromosome",
      earlierChromosome: "chrM",
      currentChromosome: "chr1",
    },
    {
      moment: "after its chromosome is looked up",
      earlierChromosome: "chr1",
      currentChromosome: "chr1",
    },
  ])(
    "cancels one read without breaking other or later reads of the file, $moment",
    async ({ earlierChromosome, currentChromosome }) => {
      // A track cancels its read of a region the user has moved away from while its read of
      // the new region continues on the same file object. The cancel can arrive during any
      // request either read sends, so cancel during each one in turn until both reads finish
      // first.
      const fetchMock = installFixtureFetch();
      const serveFixture = fetchMock.getMockImplementation()!;
      // Spans every fixture record on the chromosome.
      const wholeChromosome = (chromosome: string) => ({ chromosome, start: 0, end: 100 });
      const staleRegion = { chromosome: "chr1", start: 20, end: 25 };
      const staleRecords = [
        { chromosome: "chr1", start: 20, end: 30, fields: ["boundary", "200", "-"] },
      ];
      const currentRegion = wholeChromosome(currentChromosome);
      const currentRecords = sourceRecords.filter(
        (record) => record.chromosome === currentChromosome,
      );
      let cancelledReads = 0;

      for (let cancelAt = 1; ; cancelAt++) {
        fetchMock.mockImplementation(serveFixture);
        const file = createBigBedFile({ url, schema: bed3Schema });
        if (earlierChromosome !== undefined) await file.read(wholeChromosome(earlierChromosome));

        const controller = new AbortController();
        const reason = new DOMException(`cancelled during request ${cancelAt}`, "AbortError");
        let requests = 0;
        fetchMock.mockImplementation((input, init) => {
          if (++requests === cancelAt) controller.abort(reason);
          // Like fetch, a request whose signal is aborted rejects with the signal's reason.
          if (init?.signal?.aborted) return Promise.reject(init.signal.reason);
          return serveFixture(input, init);
        });

        const [stale, current] = await Promise.allSettled([
          file.read(staleRegion, { signal: controller.signal }),
          file.read(currentRegion),
        ]);
        const requestsSent = requests;

        expect(current).toEqual({ status: "fulfilled", value: currentRecords });
        // The stale read rejects with the cancel's reason, unless it had already finished.
        expect(stale).toEqual(
          stale.status === "rejected"
            ? { status: "rejected", reason }
            : { status: "fulfilled", value: staleRecords },
        );
        if (stale.status === "rejected") cancelledReads++;
        // Nothing the cancelled read left in the file's caches is wrong.
        await expect(file.read(staleRegion)).resolves.toEqual(staleRecords);
        // Both reads finished before request `cancelAt`, so every request has been covered.
        if (requestsSent < cancelAt) break;
      }
      expect(cancelledReads).toBeGreaterThan(0);
    },
  );

  it("checks cancellation before query work when metadata is cached", async () => {
    const fetchMock = installFixtureFetch();
    const file = createBigBedFile({ url, schema: bed3Schema });
    const region = { chromosome: "chr1", start: 10, end: 20 };
    await file.read(region);
    fetchMock.mockClear();

    const controller = new AbortController();
    const reason = new DOMException("cancelled cached read", "AbortError");
    controller.abort(reason);

    await expect(file.read(region, { signal: controller.signal })).rejects.toBe(reason);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves a native cancellation reason through the public read API", async () => {
    const fetchMock = installFixtureFetch();
    const controller = new AbortController();
    const reason = new DOMException("cancelled", "AbortError");
    controller.abort(reason);

    const file = createBigBedFile({ url, schema: bed3Schema });
    await expect(
      file.read({ chromosome: "chr1", start: 0, end: 100 }, { signal: controller.signal }),
    ).rejects.toBe(reason);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps regular object properties positionally, infers coercions, and retains trailing fields", async () => {
    installFixtureFetch();
    const ccreStyleSchema = z.object({
      accession: z.string().transform((value) => value.toUpperCase()),
      score: z.coerce.number(),
    });
    const file = createBigBedFile({ url, schema: ccreStyleSchema });
    const records = await file.read({ chromosome: "chr1", start: 10, end: 11 });
    expectTypeOf(records).toEqualTypeOf<
      Array<GenomicRecord & z.output<typeof ccreStyleSchema> & { fields: string[] }>
    >();
    expect(records).toEqual([
      {
        chromosome: "chr1",
        start: 10,
        end: 20,
        accession: "ALPHA",
        score: 100,
        fields: ["+"],
      },
    ]);
    expect(Object.keys(records[0])).toEqual([
      "chromosome",
      "start",
      "end",
      "accession",
      "score",
      "fields",
    ]);
  });

  it("rejects too-few source fields with a Zod error", async () => {
    installFixtureFetch();
    const fourFieldSchema = z.object({
      name: z.string(),
      score: z.coerce.number(),
      strand: z.string(),
      absent: z.string().default("must not be invented"),
    });
    const incompatibleFile = createBigBedFile({ url, schema: fourFieldSchema });
    await expect(
      incompatibleFile.read({ chromosome: "chr1", start: 10, end: 11 }),
    ).rejects.toBeInstanceOf(z.ZodError);
  });

  it("awaits property transforms sequentially with inferred output", async () => {
    installFixtureFetch();
    const parseOrder: string[] = [];
    const asynchronousSchema = z.object({
      name: z.string().transform((value) =>
        Promise.resolve().then(() => {
          parseOrder.push("name");
          return value.toUpperCase();
        }),
      ),
      score: z.coerce.number().refine(async (value) => {
        await Promise.resolve();
        parseOrder.push("score");
        return value === 100;
      }),
    });
    const file = createBigBedFile({ url, schema: asynchronousSchema });
    const records = await file.read({ chromosome: "chr1", start: 10, end: 11 });

    expectTypeOf(records).toEqualTypeOf<
      Array<
        GenomicRecord & {
          [Key in keyof z.output<typeof asynchronousSchema>]: Awaited<
            z.output<typeof asynchronousSchema>[Key]
          >;
        } & { fields: string[] }
      >
    >();
    expect(records).toEqual([
      {
        chromosome: "chr1",
        start: 10,
        end: 20,
        name: "ALPHA",
        score: 100,
        fields: ["+"],
      },
    ]);
    expect(parseOrder).toEqual(["name", "score"]);
  });

  it("checks cancellation after each awaited property parse", async () => {
    installFixtureFetch();
    const controller = new AbortController();
    const reason = new DOMException("cancelled during schema parsing", "AbortError");
    const secondProperty = vi.fn((value: string) => value);
    const schema = z.object({
      name: z.string().transform(async (value) => {
        await Promise.resolve();
        controller.abort(reason);
        return value;
      }),
      score: z.string().transform(secondProperty),
    });

    const file = createBigBedFile({ url, schema });
    await expect(
      file.read({ chromosome: "chr1", start: 0, end: 100 }, { signal: controller.signal }),
    ).rejects.toBe(reason);
    expect(secondProperty).not.toHaveBeenCalled();
  });

  it("rejects invalid, reserved, integer-index-like, refined, and wrapped schemas synchronously", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(() => createBigBedFile({ url: "/relative.bb", schema: bed3Schema })).toThrow(TypeError);
    expect(() => createBigBedFile({ url, schema: {} as never })).toThrow(TypeError);
    expect(() =>
      createBigBedFile({
        url,
        schema: z.object({ chromosome: z.string() }) as never,
      }),
    ).toThrow("reserved field chromosome");
    expect(() =>
      createBigBedFile({
        url,
        schema: z.object({ name: z.string() }).refine(() => true) as never,
      }),
    ).toThrow("object-level refinements");
    expect(() =>
      createBigBedFile({
        url,
        schema: z.object({ name: z.string() }).transform((value) => value) as never,
      }),
    ).toThrow("plain Zod 4 object schema");
    for (const fieldName of ["0", "1", "4294967294"]) {
      expect(() =>
        createBigBedFile({
          url,
          schema: z.object({ [fieldName]: z.string() }),
        }),
      ).toThrow("integer-index-like");
    }
    expect(() =>
      createBigBedFile({
        url,
        schema: z.object({ field1: z.string(), "01": z.string(), "4294967295": z.string() }),
      }),
    ).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts strict objects and rejects loose or catchall object policies synchronously", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const strictSchema = z.strictObject({ name: z.string() });
    const looseSchema = z.looseObject({ name: z.string() });
    const catchallSchema = z.object({ name: z.string() }).catchall(z.string());

    expect(() => createBigBedFile({ url, schema: strictSchema })).not.toThrow();
    expect(() => createBigBedFile({ url, schema: looseSchema as never })).toThrow(
      "strip or strict unknown-key policy",
    );
    expect(() => createBigBedFile({ url, schema: catchallSchema as never })).toThrow(
      "strip or strict unknown-key policy",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts an explicit never catchall consistently with strict objects", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const schema = z.object({ name: z.string() }).catchall(z.never());

    expect(() => createBigBedFile({ url, schema })).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects wrapped never catchalls and symbol-keyed shapes synchronously", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const wrappedNever = z.object({ name: z.string() }).catchall(z.never().readonly());
    const symbolKey = Symbol("field");
    const symbolSchema = z.object({ name: z.string(), [symbolKey]: z.string() });

    expect(() => createBigBedFile({ url, schema: wrappedNever as never })).toThrow(
      "strip or strict unknown-key policy",
    );
    expect(() => createBigBedFile({ url, schema: symbolSchema as never })).toThrow(
      "string property names",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("decodes __proto__ as an ordered own property without changing prototypes", async () => {
    installFixtureFetch();
    const shape = Object.create(null) as Record<string, z.ZodType>;
    Object.defineProperty(shape, "__proto__", {
      enumerable: true,
      value: z.string().transform(async (value) => value.toUpperCase()),
    });
    Object.defineProperty(shape, "score", { enumerable: true, value: z.coerce.number() });
    const schema = z.object(shape);
    const file = createBigBedFile({ url, schema });

    const [record] = await file.read({ chromosome: "chr1", start: 10, end: 11 });

    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
    expect(Object.hasOwn(record, "__proto__")).toBe(true);
    expect(record["__proto__"]).toBe("ALPHA");
    expect(record).toMatchObject({
      chromosome: "chr1",
      start: 10,
      end: 20,
      score: 100,
      fields: ["+"],
    });
    expect(Object.keys(record)).toEqual([
      "chromosome",
      "start",
      "end",
      "__proto__",
      "score",
      "fields",
    ]);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it("rejects a non-BigBed container", async () => {
    const bigWig = fixture.slice();
    new DataView(bigWig.buffer, bigWig.byteOffset, bigWig.byteLength).setUint32(
      0,
      0x888ffc26,
      true,
    );
    installFixtureFetch(bigWig);
    const file = createBigBedFile({ url, schema: bed3Schema });
    await expect(file.read({ chromosome: "chr1", start: 0, end: 1 })).rejects.toThrow(
      "Expected a BigBed file",
    );
    await expect(createBigBedFile({ url, schema: bed3Schema }).getHeader()).rejects.toThrow(
      "Expected a BigBed file",
    );
  });
});

function verifySchemaTypeRestrictions(): void {
  const reservedFieldSchema = z.object({ fields: z.string() });
  // @ts-expect-error protected record names cannot be declared by a custom schema
  createBigBedFile({ url, schema: reservedFieldSchema });

  const wrappedSchema = z.object({ label: z.string() }).transform((value) => value);
  // @ts-expect-error object-level schema wrappers are not supported
  createBigBedFile({ url, schema: wrappedSchema });

  const catchallSchema = z.object({ label: z.string() }).catchall(z.string());
  // @ts-expect-error catchall output index signatures are not supported
  createBigBedFile({ url, schema: catchallSchema });

  const looseSchema = z.looseObject({ label: z.string() });
  // @ts-expect-error loose output index signatures are not supported
  createBigBedFile({ url, schema: looseSchema });

  createBigBedFile({ url, schema: z.strictObject({ label: z.string() }) });
  createBigBedFile({ url, schema: z.object({ label: z.string() }).catchall(z.never()) });

  const wrappedNeverSchema = z.object({ label: z.string() }).catchall(z.never().readonly());
  // @ts-expect-error only an actual ZodNever catchall is supported
  createBigBedFile({ url, schema: wrappedNeverSchema });

  const symbolKey = Symbol("field");
  const symbolSchema = z.object({ label: z.string(), [symbolKey]: z.string() });
  // @ts-expect-error positional schemas support string keys only
  createBigBedFile({ url, schema: symbolSchema });
}

void verifySchemaTypeRestrictions;
