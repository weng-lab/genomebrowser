import { describe, expect, it, vi } from "vitest";
import type { TrackResources } from "@weng-lab/genomebrowser";
import { ccreBigBedModule } from "../../src/ccre";
import { bedSchemas } from "@weng-lab/genomebrowser-tracks/shared";

const reader = vi.hoisted(() => ({ read: vi.fn(), createBigBedFile: vi.fn() }));
vi.mock("@weng-lab/genomic-reader", async (original) => ({
  ...(await original<typeof import("@weng-lab/genomic-reader")>()),
  createBigBedFile: reader.createBigBedFile,
}));

function createResources(): TrackResources {
  const values = new Map<string, unknown>();
  return {
    get: <T>(key: string) => values.get(key) as T | undefined,
    set: (key, value) => {
      values.set(key, value);
    },
    delete: (key) => {
      values.delete(key);
    },
    clear: () => values.clear(),
  };
}

describe("cCRE BigBed track", () => {
  it("defines a distinct module type", () => {
    const track = ccreBigBedModule.create({
      base: {
        id: "ccres",
        title: "cCREs",
      },
      config: { url: "YOUR_URL_HERE" },
    });

    expect(track.type).toBe("ccre-bigbed");
    expect(track.config.rowHeight).toBe(12);
  });

  it("passes the fetch signal to the BigBed reader so superseded reads cancel", async () => {
    reader.read.mockReset().mockResolvedValue([]);
    reader.createBigBedFile.mockReset().mockReturnValue({ read: reader.read });
    const region = { chromosome: "chr1", start: 100, end: 200 };
    const { signal } = new AbortController();

    await ccreBigBedModule.fetch({
      track: {
        base: { id: "ccres", display: "dense" },
        type: "ccre-bigbed",
        config: { url: "YOUR_URL_HERE", rowHeight: 12 },
      },
      demand: {
        basePairDetail: false,
        assembly: { id: "test", chromosomes: { chr1: 1_000 } },
        region,
        visibleRegion: region,
        width: 100,
      },
      resources: createResources(),
      signal,
    });

    expect(reader.read).toHaveBeenCalledWith(region, { signal });
  });

  it("parses the aggregate cCRE columns", () => {
    expect(Object.keys(bedSchemas.ccre.shape)).toEqual([
      "name",
      "score",
      "strand",
      "thickStart",
      "thickEnd",
      "color",
      "ccreClass",
    ]);

    expect(
      bedSchemas.ccre.parse({
        name: "EH38E4064188",
        score: "0",
        strand: ".",
        thickStart: "10",
        thickEnd: "20",
        color: "255,205,0",
        ccreClass: "dELS",
      }),
    ).toEqual({
      name: "EH38E4064188",
      score: 0,
      strand: ".",
      thickStart: 10,
      thickEnd: 20,
      color: "rgb(255,205,0)",
      ccreClass: "dELS",
    });
  });
});
