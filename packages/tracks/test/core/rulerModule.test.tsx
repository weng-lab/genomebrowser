// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { hg38 } from "@weng-lab/genomebrowser";
import { rulerModule, type RulerData } from "@weng-lab/genomebrowser-tracks/ruler";
import { tickStep } from "../../src/ruler/helpers";
import { enter, field } from "../settings/fields";
import { mountTrack } from "../mountTrack";
import { createResources } from "../trackResources";

const { read, createFile } = vi.hoisted(() => ({ read: vi.fn(), createFile: vi.fn() }));
// Only the fetch cases reach the reader; rendering cases pass literal data.
vi.mock("@weng-lab/genomic-reader", () => ({ createTwoBitFile: createFile }));
const region = { chromosome: "chr1", start: 100, end: 110 };
const input = { base: { id: "ruler", title: "Reference" }, config: {} };
const url = "https://example.test/reference.2bit";
afterEach(async () => {
  vi.resetAllMocks();
});
/** The ruler's markup in a mounted browser whose span and width decide base-pair detail. */
async function render(width: number, data: RulerData, sequenceUrl: string | null = url) {
  const view = await mountTrack({
    module: rulerModule,
    track: {
      ...input,
      config: { sequenceUrl: sequenceUrl ?? undefined },
    },
    data,
    region,
    width,
  });
  return view.content.innerHTML;
}
describe("ruler module", () => {
  it("rejects invalid highlight colors and non-HTTP reference URLs", () => {
    expect(() =>
      rulerModule.create({ ...input, config: { sequenceHighlightColor: "invalid" } }),
    ).toThrow(/six-digit hexadecimal color/);
    expect(() =>
      rulerModule.create({ ...input, config: { sequenceUrl: "file:///ref.2bit" } }),
    ).toThrow(/sequenceUrl/);
  });
  it("uses readable tick intervals at chromosome and base scale", async () => {
    expect(tickStep(1000, 1000)).toBe(200);
    expect(tickStep(1, 1000)).toBe(1);
    expect(tickStep(250_000_000, 1000)).toBe(50_000_000);
    const markup = await render(1000, { records: [] }, null);
    expect(markup).toContain("100");
    expect(markup).not.toContain("Zoom in");
  });
  it("labels ticks with one-based positions over the centers of their bases", async () => {
    const markup = await render(120, { records: [{ ...region, sequence: "ACGTNacgtn" }] });
    const tickLabels = [...markup.matchAll(/<text x="([\d.]+)" y="9"[^>]*>([\d,]+)<\/text>/g)];
    // The 10-base view [100, 110) shows positions 101-110, so its only step-10 label is 110.
    expect(tickLabels.map(([, x, label]) => [label, x])).toEqual([["110", "114"]]);
    const lastBase = /aria-label="chr1:110 N"[^>]*><g><rect[^>]*><\/rect><text x="([\d.]+)"/.exec(
      markup,
    );
    expect(lastBase?.[1]).toBe("114");
  });
  it("distinguishes soft-masked bases after editing the host ruler's display", async () => {
    const view = await mountTrack({
      module: rulerModule,
      track: { ...input, source: "host", config: { sequenceUrl: url } },
      data: { records: [{ ...region, sequence: "ACGTNacgtn" }] },
      region,
      width: 120,
    });
    expect(view.content.innerHTML).toContain('aria-label="chr1:106 A"');
    expect(view.content.innerHTML).toContain('aria-label="chr1:110 N"');
    const dialog = await view.openSettings();
    expect(field(dialog, "2bit URL").disabled).toBe(true);
    await enter(field(dialog, "Sequence highlight color"), "#ff8800");
    await view.settle(() => field(dialog, "Distinguish masked bases").click());

    expect(view.trackStore.getState().getTrack("ruler")?.config.sequenceHighlightColor).toBe(
      "#FF8800",
    );
    expect(view.content.innerHTML).toContain('aria-label="chr1:106 a"');
    expect(view.content.innerHTML).toContain('aria-label="chr1:101 A"');
    expect(view.content.innerHTML).toContain('fill="#228b22"');
  });
  it("reports a failed reference read", async () => {
    expect(await render(120, { records: [], error: "CORS" })).toContain(
      "Reference sequence unavailable",
    );
  });
  it("avoids broad sequence reads, caches the reader and changes sources", async () => {
    const cached = createResources();
    read.mockResolvedValue([{ ...region, sequence: "ACGTNacgtn" }]);
    createFile.mockReturnValue({ read });
    const fetch = (width: number, sequenceUrl?: string, viewportSpan = 10) =>
      rulerModule.fetch({
        track: {
          base: {
            id: "ruler",
            display: "full",
          },
          type: "ruler",
          config: { ...rulerModule.create(input).config, sequenceUrl },
        },
        demand: {
          basePairDetail: viewportSpan <= 100,
          region: { ...region, end: region.start + viewportSpan },
          visibleRegion: { ...region, end: region.start + viewportSpan },
          width,
          assembly: hg38,
        },
        resources: cached,
      });
    await fetch(1000);
    await fetch(999, url, 200);
    expect(createFile).not.toHaveBeenCalled();
    expect(await fetch(120, url)).toMatchObject({ records: [{ sequence: "ACGTNacgtn" }] });
    await fetch(1000, url, 80);
    expect(read).toHaveBeenCalledWith({ ...region, end: 180 }, { signal: undefined });
    await fetch(2000, url, 90);
    expect(read).toHaveBeenCalledWith({ ...region, end: 190 }, { signal: undefined });
    await fetch(119, url);
    expect(createFile).toHaveBeenCalledTimes(1);
    await fetch(240, "https://example.test/other.2bit");
    expect(createFile).toHaveBeenCalledTimes(2);
    read.mockRejectedValueOnce(new Error("range access denied"));
    expect(await fetch(120, url)).toEqual({ records: [], error: "range access denied" });
    expect((await fetch(120, url)).records).toHaveLength(1);
  });
  it("passes the abort signal to the reader and rethrows aborted reads", async () => {
    const controller = new AbortController();
    const abortError = new DOMException("Aborted", "AbortError");
    read.mockImplementationOnce(async () => {
      controller.abort();
      throw abortError;
    });
    createFile.mockReturnValue({ read });
    const request = rulerModule.fetch({
      track: {
        base: { id: "ruler", display: "full" },
        type: "ruler",
        config: { ...rulerModule.create(input).config, sequenceUrl: url },
      },
      demand: { basePairDetail: true, region, visibleRegion: region, width: 1000, assembly: hg38 },
      resources: createResources(),
      signal: controller.signal,
    });

    await expect(request).rejects.toBe(abortError);
    expect(read).toHaveBeenLastCalledWith(region, { signal: controller.signal });
  });
});
