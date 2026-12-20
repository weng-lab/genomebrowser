// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { readerFixture, serveRanges } from "../fixtures/rangeHost";
import { columns } from "../../src/bigwig/viewport/columns";
import { createWindowPainter } from "../../src/bigwig/viewport/preview";
import { configSchema } from "../../src/bigwig/schema";
import { exportTrackSvg } from "../exportTrackSvg";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
afterEach(() => vi.unstubAllGlobals());

async function mountSignals(engine: "v1" | "v2" = "v2", trackWidth = 1000) {
  const file = readerFixture("bigwig/basic.bw");
  const requests = serveRanges(() => file);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const browser = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 12000 } },
    region: { chromosome: "chr1", start: 1000, end: 2000 },
    trackWidth,
  });
  const hover = vi.fn<(item: unknown) => void>();
  const tracks = createTrackStore({
    modules: [bigWigModule],
    tracks: (["dense", "full"] as const).map((display) =>
      bigWigModule.create(
        {
          base: { id: display, title: display, display, color: "#2266aa", height: 80 },
          config: { url: "https://example.test/basic.bw" },
        },
        { onHover: hover },
      ),
    ),
  });
  async function settle() {
    await act(async () => {
      if (!browser.getState().isLoading) return;
      await new Promise<void>((resolve) => {
        const off = browser.subscribe((state) => {
          if (!state.isLoading) {
            off();
            resolve();
          }
        });
      });
    });
  }
  await act(async () =>
    root.render(
      <GenomeBrowser engine={engine} sizing="fixed" browserStore={browser} trackStore={tracks} />,
    ),
  );
  await settle();
  const svg = container.querySelector<SVGSVGElement>("#browserSVG")!;
  const point = { x: 0, y: 0, matrixTransform: () => ({ x: point.x, y: point.y }) };
  Object.assign(svg, {
    createSVGPoint: () => point,
    getScreenCTM: () => ({ inverse: () => ({}) }),
  });
  const row = (id: string) => svg.querySelector<SVGGElement>(`[data-track-id="${id}"]`)!;
  return { svg, row, requests, browser, tracks, hover, settle };
}

it("uses real range data for a compact vector export and preserves values across gaps and a return pan", async () => {
  const { row, svg, browser, requests, hover, settle } = await mountSignals();
  const dense = row("dense");
  expect(dense.querySelectorAll("g[clip-path] path[fill]").length).toBeGreaterThan(1);
  expect(dense.querySelectorAll("rect").length).toBeLessThan(30);
  const image = await exportTrackSvg(svg);
  expect(image).toContain('fill="#2266aa"');
  expect(image).not.toContain("<image");
  const surface = Array.from(
    dense.querySelectorAll<SVGRectElement>('g[clip-path] rect[pointer-events="all"]'),
  ).at(-1)!;
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 3000, 80);
  for (const clientX of [1001, 1001, 1060, 1100]) {
    await act(async () => {
      surface.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX }));
    });
  }
  expect(hover.mock.calls.map(([item]) => item)).toEqual([
    { x: 1001, min: 6.5, max: 6.5 },
    { x: 1100, min: 7, max: 7 },
  ]);
  const count = requests.mock.calls.length;
  for (const start of [2000, 1000]) {
    await act(async () => {
      browser.getState().setRegion({ chromosome: "chr1", start, end: start + 1000 });
    });
    await settle();
  }
  expect(requests.mock.calls.length).toBe(count);
  expect(await exportTrackSvg(svg)).toContain('fill="#2266aa"');
});

it("selects the same signal bins as the SVG renderer at fractional scales", async () => {
  async function sample(engine: "v1" | "v2") {
    const { row, browser, hover, settle } = await mountSignals(engine, 128);
    // The overscan width rounds just above 384 at 91 bases and just below it at 98.
    for (const span of [91, 98]) {
      await act(async () => {
        browser.getState().setRegion({ chromosome: "chr1", start: 1000, end: 1000 + span });
      });
      await settle();
      const surface = row("full").querySelector<SVGRectElement>(
        'g[clip-path] rect[pointer-events="all"]:last-child',
      )!;
      surface.getBoundingClientRect = () => new DOMRect(-128, 0, 384, 80);
      await act(async () => {
        for (const clientX of [2, 3, 8, 13]) {
          surface.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX }));
        }
        surface.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
      });
    }
    return hover.mock.calls.map(([item]) => item);
  }
  const original = await sample("v1");
  expect(original.length).toBeGreaterThan(0);
  expect(await sample("v2")).toEqual(original);
});

it("keeps extrema outside the viewport off the axis and supports changing display settings without a new request", async () => {
  const { row, tracks, browser, settle, requests } = await mountSignals();
  await act(async () => {
    browser.getState().setRegion({ chromosome: "chr1", start: 1000, end: 1150 });
  });
  await settle();
  const labels = () =>
    Array.from(row("full").querySelectorAll("g[clip-path] text"), (node) => node.textContent);
  expect(labels()).toEqual(["7", "6.5"]);
  const count = requests.mock.calls.length;
  await act(async () => {
    tracks.getState().updateTrack("full", { config: { fillWithZero: true } });
  });
  expect(labels()).toEqual(["7", "0"]);
  expect(requests.mock.calls.length).toBe(count);
});

it("moves a cached preview by transform and refills unknown areas when a survey arrives", () => {
  const paint = createWindowPainter();
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const close = columns({ chromosome: "chr1", start: 1000, end: 1150 }, 150);
  close.low.fill(1);
  close.high.fill(2);
  const parent = columns({ chromosome: "chr1", start: 0, end: 5000 }, 500);
  parent.low.fill(0);
  parent.high.fill(20);
  const sources = vi.fn<() => (typeof close)[]>().mockReturnValue([close]);
  const move = (start: number, revision: number) =>
    paint(
      group,
      {
        id: "bigwig",
        display: "full",
        config: configSchema.parse({ url: "https://example.test/test.bw" }),
        width: 100,
        height: 60,
        color: "#2266aa",
        data: close,
        region: close.region,
        visibleRegion: { chromosome: "chr1", start, end: start + 100 },
      },
      5000,
      revision,
      sources,
    );
  move(1050, 1);
  const layer = group.firstElementChild!;
  const original = layer.getAttribute("transform");
  expect(group.querySelector('[fill="#edf1f3"]')).not.toBeNull();
  move(1060, 1);
  expect(layer.getAttribute("transform")).not.toBe(original);
  expect(sources).toHaveBeenCalledTimes(1);
  sources.mockReturnValue([parent, close]);
  move(1060, 2);
  expect(group.querySelector('[fill="#edf1f3"]')).toBeNull();
  expect(sources).toHaveBeenCalledTimes(2);
  // A new cache entry cannot invalidate a fully covered strip at this scale.
  move(1080, 3);
  expect(sources).toHaveBeenCalledTimes(2);
  move(1250, 3);
  expect(sources).toHaveBeenCalledTimes(3);
});
