// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { mountTrack } from "../mountTrack";

const base = { id: "signal", title: "Signal", color: "#2266aa", height: 80 };
const config = { url: "YOUR_URL_HERE" };
const region = { chromosome: "chr1", start: 0, end: 100 };
const overscan = {
  region,
  visibleRegion: { ...region, start: 40, end: 60 },
  width: 5,
  data: [
    { kind: "value" as const, ...region, end: 20, value: 10 },
    { kind: "value" as const, ...region, start: 40, end: 60, value: 1 },
  ],
};

describe("BigWig module", () => {
  it.each([
    { min: 1, max: 1 },
    { min: 2, max: 1 },
  ])("rejects invalid bounds %j", (yRange) => {
    expect(() => bigWigModule.create({ base, config: { ...config, yRange } })).toThrow(
      /min must be less than max/,
    );
  });

  it("rejects an invalid clamp color", () => {
    expect(() =>
      bigWigModule.create({ base, config: { ...config, clampIndicatorColor: "rebeccapurple" } }),
    ).toThrow(/six-digit hexadecimal color/);
  });

  it("aligns both clamp indicators with the signal and keeps the clipped values when hidden", async () => {
    const view = await mountTrack({
      module: bigWigModule,
      track: {
        base,
        config: { ...config, yRange: { min: -1, max: 1 }, clampIndicatorColor: "#123456" },
      },
      region,
      width: 1,
      data: [-5, 5].map((value) => ({ ...region, kind: "value" as const, value })),
    });
    const paths = (selector: string) =>
      Array.from(view.content.querySelectorAll(selector), (path) => path.getAttribute("d")?.trim());
    expect(paths('path[stroke="#123456"]')).toEqual(["M 0.5 0 l 0 2", "M 0.5 80 l 0 -2"]);
    const signal = paths("path:not([stroke])");
    expect(signal).toEqual([
      "M 0 40 L 0 40 L 0 80 L 1 80 L 1 40",
      "M 0 40 L 0 40 L 0 0 L 1 0 L 1 40",
    ]);

    await view.update({ config: { showClampIndicators: false } });
    expect(paths("path[stroke]")).toEqual([]);
    expect(paths("path")).toEqual(signal);
  });

  it("fits the visible signal, clips overscan, and leaves genomic highlights visible", async () => {
    const { content } = await mountTrack({
      module: bigWigModule,
      track: { base, config },
      ...overscan,
    });
    expect(content.querySelector('path[stroke="#ff0000"]')?.getAttribute("d")?.trim()).toBe(
      "M 0.5 0 l 0 2",
    );
    expect(content.querySelector('path[fill="#2266aa"]')?.getAttribute("d")).toContain(
      "L 2 0 L 3 0",
    );
    expect(content.querySelector('rect[fill="#ffffff"]')).toBeNull();
  });

  it("saturates the visible maximum and clipped values in dense mode without indicators", async () => {
    const { content } = await mountTrack({
      module: bigWigModule,
      track: { base: { ...base, display: "dense" }, config },
      ...overscan,
    });
    expect(
      Array.from(content.querySelectorAll('rect[fill="#2266aa"]'), (rect) =>
        rect.getAttribute("x"),
      ),
    ).toEqual(["0", "2"]);
    expect(content.querySelector("path[stroke]")).toBeNull();
  });

  it("includes missing viewport pixels in the range when filling with zero", async () => {
    const { content } = await mountTrack({
      module: bigWigModule,
      track: { base, config: { ...config, fillWithZero: true } },
      region,
      width: 50,
      visibleRegion: overscan.visibleRegion,
      data: [
        { kind: "value", ...region, start: 40, end: 45, value: 2 },
        { kind: "value", ...region, start: 55, end: 60, value: 4 },
      ],
    });

    expect(content.querySelector("line")?.getAttribute("y1")).toBe("80");
    expect(content.querySelector('path[fill="#2266aa"]')?.getAttribute("d")).toContain(
      "L 20 40 L 21 40",
    );
  });
});
