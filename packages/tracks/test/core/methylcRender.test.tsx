// @vitest-environment jsdom
import { expect, it } from "vitest";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import { mountTrack } from "../mountTrack";

it("scales methylation and depth to the visible region, not the off-screen margin", async () => {
  const region = { chromosome: "chr1", start: 0, end: 100 };
  const record = (start: number, value: number) => ({
    kind: "value" as const,
    chromosome: "chr1",
    start,
    end: start + 10,
    value,
  });
  const view = await mountTrack({
    module: methylCModule,
    track: {
      base: { id: "methylc", title: "MethylC", height: 100 },
      config: {
        urls: {
          plusStrand: {
            cpg: { url: "https://example.org/cpg.bw" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "https://example.org/depth.bw" },
          },
          minusStrand: {
            cpg: { url: "" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "" },
          },
        },
      },
    },
    // Off screen, past 50, each channel has a larger value than anything visible.
    data: [
      [record(10, 0.4), record(70, 0.9)],
      [],
      [],
      [record(10, 70), record(70, 371)],
      [],
      [],
      [],
      [],
    ],
    region,
    visibleRegion: { ...region, end: 50 },
    width: 200,
  });

  const labels = view.container.textContent;
  expect(labels).toContain("0.4");
  expect(labels).toContain("Depth 70");
  expect(labels).not.toContain("0.9");
  expect(labels).not.toContain("Depth 371");
});

it("starts the automatic scales at zero so the lowest visible value keeps its height", async () => {
  const region = { chromosome: "chr1", start: 0, end: 100 };
  const record = (start: number, value: number) => ({
    kind: "value" as const,
    chromosome: "chr1",
    start,
    end: start + 50,
    value,
  });
  const view = await mountTrack({
    module: methylCModule,
    track: {
      base: { id: "methylc", title: "MethylC", height: 100 },
      config: {
        urls: {
          plusStrand: {
            cpg: { url: "https://example.org/cpg.bw" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "https://example.org/depth.bw" },
          },
          minusStrand: {
            cpg: { url: "" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "" },
          },
        },
      },
    },
    data: [
      [record(0, 0.8), record(50, 1)],
      [],
      [],
      [record(0, 50), record(50, 70)],
      [],
      [],
      [],
      [],
    ],
    region,
    width: 200,
  });

  const labels = [...view.container.querySelectorAll("text")].map((label) => label.textContent);
  expect(labels).toEqual(expect.arrayContaining(["1", "0", "Depth 70", "Depth 0"]));
  expect(labels).not.toContain("0.8");
  expect(labels).not.toContain("Depth 50");
  // The 0.8 bar fills 80% of the plus half (50px), not nothing.
  const cpg = view.content.querySelector('path[fill="#648bd8"]');
  expect(cpg?.getAttribute("d")).toMatch(/ 10(\.0+)? /);
});

it("draws no depth line across a viewport with no depth records", async () => {
  const region = { chromosome: "chr1", start: 0, end: 300 };
  const record = (start: number, value: number) => ({
    kind: "value" as const,
    chromosome: "chr1",
    start,
    end: start + 1,
    value,
  });
  const view = await mountTrack({
    module: methylCModule,
    track: {
      base: { id: "methylc", title: "MethylC", height: 100 },
      config: {
        urls: {
          plusStrand: {
            cpg: { url: "" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "https://example.org/plus-depth.bw" },
          },
          minusStrand: {
            cpg: { url: "" },
            chg: { url: "" },
            chh: { url: "" },
            depth: { url: "https://example.org/minus-depth.bw" },
          },
        },
      },
    },
    // Depth flanks the viewport on both sides but has nothing inside it, on either strand.
    data: [
      [],
      [],
      [],
      [record(90, 70), record(220, 371)],
      [],
      [],
      [],
      [record(80, 20), record(230, 40)],
    ],
    region,
    visibleRegion: { ...region, start: 100, end: 200 },
    width: 300,
  });

  expect(view.content.querySelector('path[stroke="#525252"]')).toBeNull();
});
