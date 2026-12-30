import { afterEach, expect, it, vi } from "vitest";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { readerFixture, requestUrl, serveRanges } from "../fixtures/rangeHost";
import { createResources } from "../trackResources";

const file = readerFixture("bigwig/basic.bw");
const first = "https://example.test/a.bw";
const region = { chromosome: "chr1", start: 0, end: 10_496 };
const demand = {
  assembly: { id: "test", chromosomes: { chr1: 12_000 } },
  region,
  visibleRegion: region,
  basePairDetail: false,
  width: 2,
};
const track = (url: string) =>
  bigWigModule.create({ base: { id: "signal", title: "Signal" }, config: { url } });

afterEach(() => vi.unstubAllGlobals());

it("uses the coarsest level with two summaries per pixel and switches to raw values at base resolution", async () => {
  const request = serveRanges(() => file);
  const { signal } = new AbortController();
  const context = { track: track(first), resources: createResources(), signal };

  // At two pixels the 2,624-base level fits exactly. Its first bin combines three 656-base bins.
  const coarse = await bigWigModule.fetch({ ...context, demand });
  expect(Array.isArray(coarse)).toBe(true);
  expect(Array.isArray(coarse) && coarse[0]).toMatchObject({
    kind: "summary",
    start: 0,
    end: 1_968,
    mean: 346.25 / 800,
  });
  const finer = await bigWigModule.fetch({ ...context, demand: { ...demand, width: 3 } });
  expect(Array.isArray(finer) && finer[0]).toMatchObject({
    kind: "summary",
    start: 0,
    end: 656,
    mean: -6.25 / 281,
  });

  const detail = { ...region, start: 5, end: 15 };
  const zoomedIn = {
    ...demand,
    region: detail,
    visibleRegion: detail,
    width: 100,
    basePairDetail: true,
  };
  await expect(bigWigModule.fetch({ ...context, demand: zoomedIn })).resolves.toEqual([
    { kind: "value", chromosome: "chr1", start: 0, end: 25, value: -4.5 },
  ]);
  for (const [, init] of request.mock.calls) expect(init?.signal).toBe(signal);
});

it("reuses each source's file header within one track and opens it afresh for another", async () => {
  const second = "https://example.test/b.bw";
  const request = serveRanges(() => file);
  const shared = createResources();
  const read = (url: string, resources = shared) =>
    bigWigModule.fetch({ track: track(url), demand, resources });

  await read(first);
  await read(second);
  await read(first);
  await read(first, createResources());

  const headers = request.mock.calls
    .filter(([, init]) => new Headers(init?.headers).get("Range")?.startsWith("bytes=0-"))
    .map(([input]) => requestUrl(input));
  expect(headers).toEqual([first, second, first]);
});
