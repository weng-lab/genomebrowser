import type { GenomicRegion, TrackFetchContext } from "@weng-lab/genomebrowser";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reader = vi.hoisted(() => ({
  readBigWig: vi.fn(),
  readTwoBit: vi.fn(),
  createBigWigFile: vi.fn(),
  createTwoBitFile: vi.fn(),
}));

vi.mock("@weng-lab/genomic-reader", () => ({
  createBigWigFile: reader.createBigWigFile,
  createTwoBitFile: reader.createTwoBitFile,
}));

import { dynseqModule } from "@weng-lab/genomebrowser-tracks/dynseq";
import type { DynseqConfig } from "@weng-lab/genomebrowser-tracks/dynseq";
import { createResources } from "../trackResources";

const region: GenomicRegion = { chromosome: "chr1", start: 100, end: 110 };

function createContext(resources = createResources()) {
  return {
    track: {
      base: { id: "dynseq", display: "full" },
      type: "dynseq",
      config: dynseqModule.configSchema.parse({
        url: "https://example.test/scores.bw",
        twoBitUrl: "https://example.test/genome.2bit",
      }),
    },
    demand: {
      basePairDetail: true,
      assembly: { id: "test", chromosomes: { chr1: 1000 } },
      region,
      visibleRegion: region,
      width: 500,
    },
    resources,
  } satisfies TrackFetchContext<DynseqConfig>;
}

beforeEach(() => {
  reader.readBigWig.mockReset();
  reader.readTwoBit.mockReset();
  reader.createBigWigFile.mockReset().mockReturnValue({
    read: reader.readBigWig,
    readZoomLevel: vi.fn(),
    getZoomLevels: vi.fn(),
  });
  reader.createTwoBitFile.mockReset().mockReturnValue({ read: reader.readTwoBit });
});

describe("dynseq module", () => {
  it("requires both a score file and a reference", () => {
    expect(() =>
      dynseqModule.create({
        base: { id: "a", title: "A" },
        config: { url: "https://example.test/scores.bw" } as never,
      }),
    ).toThrow("dynseq input is invalid: config.twoBit");
  });
});

describe("dynseq fetching", () => {
  it("preserves scored intervals instead of allocating a point for every base", async () => {
    const scores = [{ kind: "value", chromosome: "chr1", start: 100, end: 110, value: 0.5 }];
    const sequences = [{ chromosome: "chr1", start: 100, end: 110, sequence: "ACGTacgtAC" }];
    reader.readBigWig.mockResolvedValue(scores);
    reader.readTwoBit.mockResolvedValue(sequences);
    const data = await dynseqModule.fetch(createContext());
    expect(data).toEqual({ signal: scores, sequence: sequences });
  });

  it("reads source values rather than a zoom summary", async () => {
    reader.readBigWig.mockResolvedValue([]);
    reader.readTwoBit.mockResolvedValue([
      { chromosome: "chr1", start: 100, end: 110, sequence: "ACGTACGTAC" },
    ]);
    const file = { read: reader.readBigWig, readZoomLevel: vi.fn(), getZoomLevels: vi.fn() };
    reader.createBigWigFile.mockReturnValue(file);

    await dynseqModule.fetch(createContext());
    expect(file.read).toHaveBeenCalledWith(region, { signal: undefined });
    expect(file.readZoomLevel).not.toHaveBeenCalled();
    expect(file.getZoomLevels).not.toHaveBeenCalled();
  });

  it("retains signal when the reference has no sequence for the region", async () => {
    const scores = [{ kind: "value", chromosome: "chr1", start: 100, end: 101, value: 1 }];
    reader.readBigWig.mockResolvedValue(scores);
    reader.readTwoBit.mockResolvedValue([]);
    expect(await dynseqModule.fetch(createContext())).toEqual({ signal: scores, sequence: [] });
  });

  it.each(["wide", "dense"])(
    "uses BigWig zoom summaries without reference reads for %s demand",
    async (mode) => {
      const context = createContext();
      const demand = {
        ...context.demand,
        basePairDetail: mode === "dense",
        region: { chromosome: "chr1", start: 0, end: 10_000 },
        width: 100,
      };
      const summaries = [
        { kind: "summary", chromosome: "chr1", start: 0, end: 10_000, min: -2, max: 3 },
      ];
      const file = {
        read: reader.readBigWig,
        getZoomLevels: vi.fn().mockResolvedValue([10, 100]),
        readZoomLevel: vi.fn().mockResolvedValue(summaries),
      };
      reader.createBigWigFile.mockReturnValue(file);
      const data = await dynseqModule.fetch({
        ...context,
        demand,
        track: {
          ...context.track,
          base: { ...context.track.base, display: mode === "dense" ? "dense" : "full" },
        },
      });
      expect(data).toEqual({ signal: summaries, sequence: [] });
      expect(file.readZoomLevel).toHaveBeenCalledTimes(1);
      // Reader request options belong to the shared fetcher. This scenario checks
      // that dynseq selects the correct region and summary resolution.
      expect(file.readZoomLevel.mock.calls[0]?.slice(0, 2)).toEqual([demand.region, 10]);
      expect(reader.readBigWig).not.toHaveBeenCalled();
      expect(reader.createTwoBitFile).not.toHaveBeenCalled();
    },
  );

  it("cancels both source reads when the request is aborted", async () => {
    const abortedReads: AbortSignal[] = [];
    const readUntilAborted = (_region: GenomicRegion, options: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        options.signal?.addEventListener("abort", () => {
          abortedReads.push(options.signal!);
          reject(options.signal!.reason);
        });
      });
    reader.readBigWig.mockImplementation(readUntilAborted);
    reader.readTwoBit.mockImplementation(readUntilAborted);
    const resources = createResources();

    // The second request reuses the cached readers from the first.
    for (let request = 0; request < 2; request++) {
      abortedReads.length = 0;
      const controller = new AbortController();
      const fetching = dynseqModule.fetch({
        ...createContext(resources),
        signal: controller.signal,
      });
      controller.abort();
      await expect(fetching).rejects.toMatchObject({ name: "AbortError" });
      expect(abortedReads).toEqual([controller.signal, controller.signal]);
    }
    expect(reader.createBigWigFile).toHaveBeenCalledTimes(1);
    expect(reader.createTwoBitFile).toHaveBeenCalledTimes(1);
  });
});
