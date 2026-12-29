// @vitest-environment jsdom

import { mountView, interact, type MountedView } from "@weng-lab/render-probe/mount";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { GenomeBrowser, createBrowserStore, createTrackStore } from "@weng-lab/genomebrowser";
import { bamModule } from "@weng-lab/genomebrowser-tracks/bam";

import { splicedReads } from "../fixtures/bamReads";

vi.mock("@weng-lab/genomic-reader", () => ({
  createBamFile: () => ({
    read: async () => [
      splicedReads[0],
      { ...splicedReads[0], readName: "forward2" },
      { ...splicedReads[0], readName: "reverse", flags: 16, strand: "-" },
    ],
  }),
}));

let mountedView: MountedView | undefined;
afterEach(() => mountedView?.unmount());

it("clears the hovered strand when minimumSupport removes it and keeps the group", async () => {
  onTestFinished(() => {
    Reflect.deleteProperty(SVGElement.prototype, "getBBox");
  });
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10000 } },
    region: { chromosome: "chr1", start: 1000, end: 1500 },
    trackWidth: 600,
  });
  const trackStore = createTrackStore({
    modules: [bamModule],
    tracks: [
      bamModule.create({
        base: { id: "bam", title: "BAM", display: "pack" },
        config: {
          url: "YOUR_URL_HERE",
          indexUrl: "YOUR_URL_HERE",
          junctions: { show: true, minimumSupport: 1 },
        },
      }),
    ],
  });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
  const svgPoint = { x: 0, y: 0, matrixTransform: () => ({ x: svgPoint.x, y: svgPoint.y }) };
  const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: () => matrix };
  Object.assign(svg, { createSVGPoint: () => svgPoint, getScreenCTM: () => matrix });
  Object.defineProperty(SVGElement.prototype, "getBBox", {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 120, height: 30 }),
  });
  const group = document.querySelector<SVGGElement>("[data-junction-group]")!;
  group.getScreenCTM = () => matrix as DOMMatrix;
  const target = group.querySelector('[data-strand="-"] path[pointer-events="stroke"]')!;
  const [x1, y1, controlX, controlY, x2, y2] = target
    .getAttribute("d")!
    .match(/-?[\d.]+/g)!
    .map(Number);
  await interact(async () => {
    target.dispatchEvent(
      new MouseEvent("mousemove", {
        bubbles: true,
        clientX: 0.25 * x1 + 0.5 * controlX + 0.25 * x2,
        clientY: 0.25 * y1 + 0.5 * controlY + 0.25 * y2,
      }),
    );
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });
  const overlay = document.querySelector("[data-genomebrowser-tooltip-overlay]");
  expect(overlay?.textContent).toContain("- (reverse)");
  expect(overlay?.textContent).toContain("1 alignments");

  // updateTrack excludes the hovered reverse strand, retaining the forward
  // strand at the same boundaries and therefore the same mounted group.
  await interact(() => {
    trackStore
      .getState()
      .updateTrack("bam", { config: { junctions: { show: true, minimumSupport: 2 } } });
  });
  expect(document.querySelector("[data-junction-group]")).toBe(group);
  expect(group.querySelector('[data-strand="-"]')).toBeNull();
  expect(group.querySelector('[data-strand="+"]')?.getAttribute("data-support")).toBe("2");
  expect(document.querySelector("[data-genomebrowser-tooltip-overlay]")).toBeNull();
});
