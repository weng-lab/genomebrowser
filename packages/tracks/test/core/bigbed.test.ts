import { afterEach, describe, expect, it, vi } from "vitest";
import { BigBedParseError, HttpStatusError } from "@weng-lab/genomic-reader";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bulkBedModule } from "@weng-lab/genomebrowser-tracks/bulkbed";
import { ccreBigBedModule } from "@weng-lab/genomebrowser-tracks/ccre";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { serveRanges } from "../fixtures/rangeHost";
import { createResources } from "../trackResources";

const base = { id: "peaks", title: "Peaks" };
const url = "https://example.org/peaks.bb";
const datasets = [{ name: "Sample", url }];
const region = { chromosome: "chr1", start: 100, end: 200 };
const demand = {
  assembly: { id: "test", chromosomes: { chr1: 1000 } },
  region,
  visibleRegion: region,
  width: 100,
  basePairDetail: true,
};
const columns = ["Enhancer", "0", ".", "100", "200", "255,205,0", "dELS"];
const bed9 = {
  ...region,
  name: "Enhancer",
  score: 0,
  strand: ".",
  thickStart: 100,
  thickEnd: 200,
  color: "rgb(255,205,0)",
};
const ccre = { ...bed9, ccreClass: "dELS", fields: [] };

afterEach(() => vi.unstubAllGlobals());

describe("BigBed column selection", () => {
  it.each([
    [undefined, { ...bed9, fields: ["dELS"] }],
    ["bed3", { ...region, fields: columns }],
    ["bed5", { ...region, name: "Enhancer", score: 0, fields: columns.slice(2) }],
    ["ccre", ccre],
  ] as const)(
    "decodes preset %s in single and grouped tracks, defaulting to BED9",
    async (bedSchema, expected) => {
      const file = singleRecordBigBed(columns);
      serveRanges((source) => (source === url ? file : 404));
      const big = bigBedModule.create({ base, config: { url, bedSchema } });
      const bulk = bulkBedModule.create({ base, config: { datasets, bedSchema } });
      await expect(
        bigBedModule.fetch({ track: big, demand, resources: createResources() }),
      ).resolves.toEqual([expected]);
      await expect(
        bulkBedModule.fetch({ track: bulk, demand, resources: createResources() }),
      ).resolves.toEqual([[{ ...expected, datasetName: "Sample" }]]);
    },
  );

  it("reads the extra cCRE class and handles itemRgb zero", async () => {
    const file = singleRecordBigBed([...columns.slice(0, 5), "0", "dELS"]);
    serveRanges(() => file);
    const track = ccreBigBedModule.create({ base, config: { url } });
    await expect(
      ccreBigBedModule.fetch({ track, demand, resources: createResources() }),
    ).resolves.toEqual([{ ...ccre, color: "rgb(0,0,0)" }]);
  });

  it("cancels superseded reads before requesting any file", async () => {
    const request = serveRanges(() => 404);
    const reason = new DOMException("Superseded", "AbortError");
    const context = { demand, signal: AbortSignal.abort(reason), resources: createResources() };
    const big = bigBedModule.create({ base, config: { url } });
    const bulk = bulkBedModule.create({ base, config: { datasets } });
    const ccres = ccreBigBedModule.create({ base, config: { url } });
    await expect(bigBedModule.fetch({ ...context, track: big })).rejects.toBe(reason);
    await expect(bulkBedModule.fetch({ ...context, track: bulk })).rejects.toBe(reason);
    await expect(ccreBigBedModule.fetch({ ...context, track: ccres })).rejects.toBe(reason);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "61.1871", "bed9 (default)", "Expected itemRgb as 0 or R,G,B"],
    ["bed9", "256,0,0", "bed9", "Expected itemRgb channels between 0 and 255"],
  ] as const)(
    "explains bad column values for preset %s",
    async (bedSchema, value, preset, detail) => {
      const file = singleRecordBigBed([...columns.slice(0, 5), value, "dELS"]);
      serveRanges(() => file);
      const track = bigBedModule.create({ base, config: { url, bedSchema } });
      const error = await bigBedModule
        .fetch({ track, demand, resources: createResources() })
        .catch((error: unknown) => error);
      if (!(error instanceof Error)) {
        throw new Error("Expected a schema error");
      }
      expect(error.cause).toBeInstanceOf(BigBedParseError);
      expect(error.message).toContain(`Column 9 (color): received "${value}"`);
      expect(error.message).toContain(detail);
      expect(error.message).toContain(`Selected schema: ${preset}.`);
      expect(error.message).toContain("config.bedSchema");
    },
  );

  it("does not mislabel network failures as schema failures", async () => {
    serveRanges(() => 404);
    const track = bigBedModule.create({ base, config: { url } });
    await expect(
      bigBedModule.fetch({ track, demand, resources: createResources() }),
    ).rejects.toBeInstanceOf(HttpStatusError);
  });

  it("rejects unknown schemas and invalid layout and dataset inputs", () => {
    expect(bigBedModule.configSchema.safeParse({ url, bedSchema: "unknown" }).success).toBe(false);
    expect(bulkBedModule.configSchema.safeParse({ datasets, bedSchema: "unknown" }).success).toBe(
      false,
    );
    expect(() => bigBedModule.create({ base, config: { url, rowHeight: 0 } })).toThrow(
      /bigbed input/,
    );
    for (const config of [{ datasets: [] }, { datasets, gap: -1 }, { datasets, rowHeight: 0 }]) {
      expect(() => bulkBedModule.create({ base, config })).toThrow(/bulkbed input/);
    }
  });
});
