// Tile ownership and shared cancellation are invisible in a final min/max path.
import type { BigWigFile, BigWigSummaryRecord } from "@weng-lab/genomic-reader";
import { describe, expect, it, vi } from "vitest";
import { createResources } from "../trackResources";
import { createBigWigViewport } from "../../src/bigwig/viewport";
import { configSchema } from "../../src/bigwig/schema";
import { ByteCache } from "../../src/bigwig/viewport/cache";
import { pack, project } from "../../src/bigwig/viewport/columns";
import { createTiles } from "../../src/bigwig/viewport/tiles";
import { createScheduler } from "../../src/bigwig/viewport/scheduler";
import type { Reply, WindowRequest } from "../../src/bigwig/viewport/protocol";

const mock = vi.hoisted(() => ({ open: vi.fn<() => BigWigFile>() }));
vi.mock("@weng-lab/genomic-reader", () => ({ createBigWigFile: mock.open }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function file() {
  const reader = {
    read: vi.fn<BigWigFile["read"]>().mockResolvedValue([]),
    getZoomLevels: vi.fn<BigWigFile["getZoomLevels"]>().mockResolvedValue([4, 16]),
    readZoomLevel: vi.fn<BigWigFile["readZoomLevel"]>().mockResolvedValue([]),
  };
  mock.open.mockReturnValue(reader);
  return reader;
}
function query(start: number, end: number): WindowRequest {
  const region = { chromosome: "chr1", start, end };
  return {
    url: "https://example.test/sample.bw",
    assembly: "test",
    limit: 200000,
    region,
    visibleRegion: region,
    width: (end - start) / 8,
    priority: "visible",
  };
}

function summary(start: number, end: number, v: number): BigWigSummaryRecord {
  return {
    kind: "summary",
    chromosome: "chr1",
    start,
    end,
    min: v,
    max: v,
    validCount: 1,
    sum: v,
    sumSquares: v * v,
    mean: v,
  };
}
const signal = () => new AbortController().signal;

describe("BigWig tile ownership", () => {
  it("keeps overhangs without the left neighbour, and skips them on interior tiles without merging equal starts", async () => {
    const reader = file();
    const rows = [summary(8180, 8200, -7), summary(8192, 8200, 4), summary(8192, 8200, 9)];
    reader.readZoomLevel.mockImplementation(async (region) =>
      rows.filter((row) => row.end > region.start && row.start < region.end),
    );
    const read = createTiles();
    const right = await read(query(8192, 8200), signal());
    expect(right?.low[0]).toBe(-7);
    expect(right?.high[0]).toBe(9);
    const both = await read(query(8184, 8200), signal());
    expect(Array.from(both!.low)).toEqual([-7, -7]);
    expect(Array.from(both!.high)).toEqual([-7, 9]);
    // A separately loaded interior tile must contribute only its own starts.
    const interior = project(query(8192, 8200));
    interior.append(pack(rows), 8192);
    expect(interior.finish()).toMatchObject({ min: 4, max: 9 });
    expect(reader.readZoomLevel).toHaveBeenCalledTimes(2);
  });

  it("cancels abandoned shared header reads and lets a new view retry immediately", async () => {
    const reader = file();
    const held = deferred<readonly number[]>();
    reader.getZoomLevels.mockReturnValueOnce(held.promise);
    const read = createTiles();
    const first = new AbortController(),
      second = new AbortController();
    const a = read(query(0, 8192), first.signal);
    const b = read(query(8192, 16384), second.signal);
    expect(reader.getZoomLevels).toHaveBeenCalledTimes(1);
    const upstream = reader.getZoomLevels.mock.calls[0][0]?.signal;
    first.abort();
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    expect(upstream?.aborted).toBe(false);
    second.abort();
    await expect(b).rejects.toMatchObject({ name: "AbortError" });
    expect(upstream?.aborted).toBe(true);
    const next = await read(query(0, 8192), signal());
    expect(next?.region).toEqual(query(0, 8192).region);
    expect(reader.getZoomLevels).toHaveBeenCalledTimes(2);
    expect(reader.readZoomLevel).toHaveBeenCalledTimes(1);
    held.resolve([4]);
  });

  it("covers a rapid zoom out of a 2 kb view with one detailed overview read", async () => {
    const reader = file();
    reader.getZoomLevels.mockResolvedValue([16, 64, 256]);
    const viewport = createBigWigViewport();
    try {
      const { url, region } = query(127000, 133000);
      await viewport.fetch({
        track: {
          type: "bigwig",
          base: { id: "example", display: "full" },
          config: configSchema.parse({ url }),
        },
        demand: {
          assembly: { id: "test", chromosomes: { chr1: 5000000 } },
          basePairDetail: false,
          region,
          visibleRegion: query(129000, 131000).region,
          width: 3000,
        },
        resources: createResources(),
      });
      expect(reader.read).toHaveBeenCalledTimes(1);
      // One range at the fine summary level can serve the entire 190 kb
      // destination, leaving the second overview slot free for another row.
      expect(reader.readZoomLevel).toHaveBeenCalledTimes(1);
      const [overview, level] = reader.readZoomLevel.mock.calls[0];
      expect(level).toBe(16);
      expect(overview.start).toBeLessThanOrEqual(35000);
      expect(overview.end).toBeGreaterThanOrEqual(225000);
    } finally {
      viewport.dispose?.();
    }
  });

  it("does not prefetch chromosome-sized raw data from files without zooms", async () => {
    const reader = file();
    reader.getZoomLevels.mockResolvedValue([]);
    const read = createTiles();
    const broad = { ...query(0, 10000000), width: 1000, limit: 10000000 };
    for (const priority of ["overview", "prefetch"] as const)
      expect(await read({ ...broad, priority }, signal())).toBeNull();
    expect(reader.read).not.toHaveBeenCalled();
    await read(query(5, 50), signal());
    expect(reader.read).toHaveBeenCalledTimes(1);
  });

  it("shares a read across rows and aborts the range only when its final consumer cancels", async () => {
    const reader = file();
    const pending = deferred<BigWigSummaryRecord[]>();
    const started = deferred<AbortSignal>();
    reader.readZoomLevel.mockImplementation((_r, _level, options) => {
      started.resolve(options!.signal!);
      return pending.promise;
    });
    const read = createTiles();
    const a = new AbortController(),
      b = new AbortController();
    const first = read(query(0, 8192), a.signal);
    const second = read(query(1024, 2048), b.signal);
    const upstream = await started.promise;
    a.abort();
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    expect(upstream.aborted).toBe(false);
    b.abort();
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    expect(upstream.aborted).toBe(true);
    expect(reader.readZoomLevel).toHaveBeenCalledTimes(1);
    pending.resolve([]);
  });

  it("leaves room for four visible rows even when slower overviews arrived first", async () => {
    const reader = file();
    const held = deferred<BigWigSummaryRecord[]>();
    const busy = deferred<void>();
    const started: number[] = [];
    reader.readZoomLevel.mockImplementation((region) => {
      started.push(region.start);
      if (started.length === 6) busy.resolve();
      return held.promise;
    });
    const scheduler = createScheduler(() => {});
    for (let id = 0; id < 7; id++) {
      scheduler.send({
        id,
        request: {
          ...query(id * 8192, (id + 1) * 8192),
          priority: id < 3 ? "overview" : "visible",
        },
      });
    }
    await busy.promise;
    scheduler.dispose();
    held.resolve([]);
    expect(started).toEqual(expect.arrayContaining([24576, 32768, 40960, 49152]));
  });

  it("lets a fresh view overtake speculative work and drops a cancelled queued prefetch", async () => {
    const reader = file();
    const held = deferred<BigWigSummaryRecord[]>();
    reader.readZoomLevel.mockReturnValueOnce(held.promise);
    const replies: Reply[] = [];
    const done = deferred<void>();
    const scheduler = createScheduler((reply) => {
      replies.push(reply);
      if (reply.id === 3) done.resolve();
    });
    scheduler.send({ id: 1, request: { ...query(0, 8192), priority: "prefetch" } });
    scheduler.send({ id: 2, request: { ...query(8192, 16384), priority: "prefetch" } });
    scheduler.send({ id: 3, request: query(16384, 24576) });
    await done.promise;
    scheduler.send({ cancel: 2 });
    expect(replies.map((r) => r.id)).toEqual([3]);
    expect(reader.readZoomLevel).toHaveBeenCalledTimes(2);
    held.resolve([]);
    scheduler.dispose();
  });

  it("bounds the number of retained projections for empty or narrow views", () => {
    const cache = new ByteCache<number>(1000000, 2);
    for (let i = 0; i < 8; i++) cache.put(String(i), i, 0);
    expect(Array.from(cache.values())).toEqual([6, 7]);
  });

  it("evicts the least recently used buffers and never keeps an oversize tile", () => {
    const cache = new ByteCache<number>(2600);
    cache.put("a", 1, 900);
    cache.put("b", 2, 900);
    expect(cache.get("a")).toBe(1);
    cache.put("c", 3, 900);
    cache.put("large", 4, 3000);
    expect([cache.get("a"), cache.get("b"), cache.get("c"), cache.get("large")]).toEqual([
      1,
      undefined,
      3,
      undefined,
    ]);
  });
});
