// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { exportBrowserImage } from "../../src/browser/download/browserImage";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { defineTrackModule } from "../../src/modules/defineTrackModule";
import type { TrackFetch, TrackViewport } from "../../src/modules/types";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const MARGIN = 100;

let container: HTMLDivElement | undefined;
let root: Root | undefined;
/** Track IDs whose requests stay pending until `release` resolves them. */
let held = new Set<string>();
let pending: { id: string; resolve: () => void }[] = [];

afterEach(async () => {
  vi.useRealTimers();
  if (root) await act(async () => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  held = new Set();
  pending = [];
});

const activate = vi.fn<(id: string) => void>();

function Renderer({ id, data }: { id: string; data: number }) {
  return (
    <rect
      data-testid={`render-${id}`}
      x={data}
      tabIndex={0}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- The test target must be an SVG feature.
      role="button"
      aria-label={id}
      onKeyDown={(event) => {
        if (event.key === "Enter") activate(id);
      }}
      onClick={() => activate(id)}
    />
  );
}

const fetch = vi.fn<TrackFetch<unknown, number>>(
  ({ track, demand }) =>
    new Promise<number>((resolve) => {
      const id = track.base.id;
      const midpoint = demand.width / 2;
      if (held.has(id)) pending.push({ id, resolve: () => resolve(midpoint) });
      else resolve(midpoint);
    }),
);

const module = defineTrackModule({
  type: "per-track-test",
  configSchema: z.object({}),
  fetch,
  render: { full: Renderer },
});

/** A 1000px track where one pixel is one base, showing 1000-2000 of a 10 kb chromosome. */
async function mountBrowser(engine: "v1" | "v2" = "v1", trackModule = module) {
  activate.mockClear();
  fetch.mockClear();
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 1_000, end: 2_000 },
    marginWidth: MARGIN,
    trackWidth: 1_000,
  });
  const trackStore = createTrackStore({
    modules: [trackModule],
    tracks: ["fast", "slow"].map((id) => module.create({ base: { id, title: id }, config: {} })),
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <GenomeBrowser
        engine={engine}
        sizing="fixed"
        browserStore={browserStore}
        trackStore={trackStore}
      />,
    ),
  );
  const svg = container.querySelector<SVGSVGElement>("#browserSVG");
  if (!svg) throw new Error("Expected the browser SVG");
  installSvgCoordinates(svg);
  return { browserStore, svg };
}

/** The x translation of a track's content group. */
function contentX(trackId: string) {
  let node = container?.querySelector(`[data-testid="render-${trackId}"]`)?.parentElement;
  while (node && !node.parentElement?.hasAttribute("clip-path")) node = node.parentElement;
  const match = node?.getAttribute("transform")?.match(/translate\(([-\d.e]+),/);
  if (!match) throw new Error(`No content transform for ${trackId}`);
  return Number(match[1]);
}

function isBlocked() {
  return container?.querySelector('[role="status"]') !== null;
}

function panTarget(svg: SVGSVGElement) {
  const target = Array.from(svg.querySelectorAll<SVGGElement>("g")).find(
    (group) => group.style.cursor === "grab",
  );
  if (!target) throw new Error("Expected a pannable track");
  installPointerCapture(target);
  return target;
}

async function drag(target: SVGGElement, fromX: number, toX: number) {
  await act(async () => {
    target.dispatchEvent(pointerEvent("pointerdown", fromX));
    target.dispatchEvent(pointerEvent("pointermove", toX));
  });
  return {
    release: () =>
      act(async () => {
        target.dispatchEvent(pointerEvent("pointerup", toX));
      }),
  };
}

async function release(trackId: string) {
  await act(async () => {
    for (const request of pending.filter((entry) => entry.id === trackId)) request.resolve();
  });
}

describe("per-track data", () => {
  it("places each track from its own data after a committed pan", async () => {
    const { browserStore, svg } = await mountBrowser();
    // Both tracks loaded 0-3000, so content starts 1000px left of the view.
    expect(contentX("fast")).toBe(MARGIN - 1_000);
    expect(contentX("slow")).toBe(MARGIN - 1_000);

    held.add("slow");
    const gesture = await drag(panTarget(svg), 800, 200);
    const draggedX = contentX("slow");
    expect(draggedX).toBe(MARGIN - 1_600);
    await gesture.release();

    const view = browserStore.getState().region;
    expect(view).toEqual({ chromosome: "chr1", start: 1_600, end: 2_600 });
    // The slow track keeps its old data exactly where the drag left it.
    expect(contentX("slow")).toBe(draggedX);
    // The fast track already shows data for 600-3600, placed from its own region.
    expect(contentX("fast")).toBe(MARGIN + (600 - view.start));

    await release("slow");
    expect(contentX("slow")).toBe(MARGIN + (600 - view.start));
  });

  it("blocks interaction until every track has loaded, while showing loaded tracks", async () => {
    const { browserStore, svg } = await mountBrowser();
    expect(isBlocked()).toBe(false);
    const target = panTarget(svg);

    held.add("slow");
    await act(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 1_000, end: 1_500 });
    });

    expect(container?.querySelector('[data-testid="render-fast"]')).not.toBeNull();
    expect(container?.querySelector('[data-testid="render-slow"]')).toBeNull();
    expect(isBlocked()).toBe(true);
    const before = browserStore.getState().region;
    const gesture = await drag(target, 800, 200);
    await gesture.release();
    expect(browserStore.getState().region).toBe(before);

    await release("slow");
    expect(container?.querySelector('[data-testid="render-slow"]')).not.toBeNull();
    expect(isBlocked()).toBe(false);
  });

  it("blocks in the same render that commits a pan needing data", async () => {
    const { svg } = await mountBrowser();
    held.add("slow");
    held.add("fast");

    const gesture = await drag(panTarget(svg), 800, 200);
    await gesture.release();

    expect(isBlocked()).toBe(true);
  });

  it("does not fetch or block for a pan inside the pre-loaded margin", async () => {
    const { browserStore, svg } = await mountBrowser();

    const gesture = await drag(panTarget(svg), 500, 300);
    await gesture.release();

    expect(browserStore.getState().region).toEqual({
      chromosome: "chr1",
      start: 1_200,
      end: 2_200,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(isBlocked()).toBe(false);
  });

  it("stops a drag at the edge of the loaded data", async () => {
    const { browserStore, svg } = await mountBrowser();

    // Data reaches 1000 bases past each edge; a 1500px drag stops at 1000.
    const gesture = await drag(panTarget(svg), 100, 1_600);
    expect(contentX("fast")).toBe(MARGIN);
    await gesture.release();

    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 0, end: 1_000 });
  });

  it("stops a wheel pan at the edge of the loaded data", async () => {
    vi.useFakeTimers();
    try {
      const { browserStore, svg } = await mountBrowser();

      await act(async () => {
        svg.dispatchEvent(new WheelEvent("wheel", { deltaX: 1_500, cancelable: true }));
      });
      expect(contentX("fast")).toBe(MARGIN - 2_000);
      // Reversing at the edge moves back at once instead of unwinding the overshoot.
      await act(async () => {
        svg.dispatchEvent(new WheelEvent("wheel", { deltaX: -100, cancelable: true }));
      });
      expect(contentX("fast")).toBe(MARGIN - 1_900);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });

      expect(browserStore.getState().region).toEqual({
        chromosome: "chr1",
        start: 1_900,
        end: 2_900,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("v2 navigation", () => {
  it("repaints a held preview when data arrives without committing or moving the camera", async () => {
    vi.useFakeTimers();
    let requestPaint: (() => void) | undefined;
    let ready = false;
    const labels: string[] = [];
    const preview: TrackViewport<unknown, number> = {
      fetch,
      render: { full: Renderer },
      paintPreview(group, props) {
        requestPaint = props.requestPaint;
        const label = ready ? "summary" : "unknown";
        if (props.id === "fast") labels.push(label);
        group.textContent = label;
        return true;
      },
    };
    const { browserStore, svg } = await mountBrowser("v2", {
      ...module,
      createViewport: () => preview,
    });
    const gesture = await drag(panTarget(svg), 600, 250);
    await act(() => vi.advanceTimersByTimeAsync(40));
    expect(svg.textContent).toContain("unknown");
    ready = true;
    for (let i = 0; i < 6; i++) requestPaint?.();
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(svg.textContent).toContain("summary");
    expect(labels).toEqual(["unknown", "summary"]);
    expect(browserStore.getState().region.start).toBe(1000);
    await gesture.release();
    await act(() => vi.advanceTimersByTimeAsync(300));
    expect(browserStore.getState().region.start).toBe(1350);
    expect(svg.textContent).not.toContain("summary");
  });

  it("keeps a pre-projected midpoint aligned during a resize and until each replacement arrives", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2", {
      ...module,
      createViewport: () => ({ fetch, render: module.render }),
    });
    held.add("slow");
    const markX = (id: string) => {
      const mark = svg.querySelector(`[data-testid="render-${id}"]`)!;
      const group = mark.closest("g[clip-path] > g")!;
      const scale = group.getAttribute("transform")?.match(/scale\(([-\d.e]+)/)?.[1];
      return contentX(id) + Number(mark.getAttribute("x")) * Number(scale ?? 1);
    };
    expect(markX("slow")).toBe(MARGIN + 500);
    await act(async () => {
      browserStore.getState().setTrackWidth(2400);
    });
    expect(markX("slow")).toBe(MARGIN + 1200);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(markX("fast")).toBe(markX("slow"));
    expect(browserStore.getState().isLoading).toBe(true);
    await release("slow");
    expect(markX("slow")).toBe(MARGIN + 1200);
  });

  it("keeps ready rows interactive and makes a retained zoom drawing inert until its own result lands", async () => {
    const { browserStore, svg } = await mountBrowser("v2");
    const feature = (id: string) =>
      svg.querySelector<SVGRectElement>(`[data-testid="render-${id}"]`)!;
    held.add("slow");
    const slow = feature("slow");
    slow.focus();
    await act(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 1250, end: 1750 });
    });
    expect(browserStore.getState().isLoading).toBe(true);
    expect(isBlocked()).toBe(false);
    expect(feature("slow")).toBe(slow);
    expect(slow.tabIndex).toBe(-1);
    expect(document.activeElement).not.toBe(slow);
    expect(contentX("slow")).toBe(MARGIN - 2500);
    expect(slow.closest("[aria-hidden=true]")).not.toBeNull();
    const select = (node: SVGRectElement) => {
      node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    };
    select(slow);
    select(feature("fast"));
    expect(activate.mock.calls).toEqual([["fast"], ["fast"]]);
    await expect(exportBrowserImage(svg, "svg")).rejects.toThrow(/finish loading/);
    await release("slow");
    expect(feature("slow").tabIndex).toBe(0);
    select(feature("slow"));
    expect(activate.mock.calls.slice(2)).toEqual([["slow"], ["slow"]]);
    expect(browserStore.getState().isLoading).toBe(false);
  });

  it("tracks a horizontal sweep past overscan without fetching per frame, even while a row is loading", async () => {
    vi.useFakeTimers();
    held.add("slow");
    const { browserStore, svg } = await mountBrowser("v2");
    const regions: number[] = [];
    browserStore.subscribe((next, prev) => {
      if (next.region !== prev.region) regions.push(next.region.start);
    });
    const wheel = (x: number) =>
      svg.dispatchEvent(new WheelEvent("wheel", { clientX: 600, deltaX: x, cancelable: true }));
    await act(async () => {
      for (let i = 0; i < 12; i++) {
        wheel(375);
        await vi.advanceTimersByTimeAsync(26);
      }
    });
    expect(contentX("fast")).toBeLessThan(MARGIN - 4800);
    expect(regions).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
    // Reverse while the last animation is still running.
    await act(async () => {
      wheel(-850);
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(regions).toEqual([4650]);
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(browserStore.getState().isLoading).toBe(true);
    await release("slow");
    expect(browserStore.getState().isLoading).toBe(false);
  });

  it("holds the pinch midpoint, commits once and accepts a keyboard click after the gesture", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2");
    const target = panTarget(svg);
    const regions: number[] = [];
    browserStore.subscribe((next, prev) => {
      if (next.region !== prev.region) regions.push(next.region.start);
    });
    await act(async () => {
      target.dispatchEvent(pointerEvent("pointerdown", 450, 1));
      target.dispatchEvent(pointerEvent("pointerdown", 750, 2));
      target.dispatchEvent(pointerEvent("pointermove", 300, 1));
      target.dispatchEvent(pointerEvent("pointermove", 900, 2));
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(regions).toEqual([]);
    expect(contentX("fast")).toBe(MARGIN - 2500);
    await expect(exportBrowserImage(svg, "svg")).rejects.toThrow(/finish loading/);
    await act(async () => {
      target.dispatchEvent(pointerEvent("pointerup", 900, 2));
      target.dispatchEvent(pointerEvent("pointerup", 300, 1));
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(regions).toEqual([1250]);
    expect(browserStore.getState().region.end).toBe(1750);
    svg
      .querySelector('[data-testid="render-fast"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(activate).toHaveBeenCalledWith("fast");
  });

  it("keeps a pending pinch when one finger continues panning before the next frame", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2");
    const target = panTarget(svg);
    const regions: number[] = [];
    browserStore.subscribe((next, prev) => {
      if (next.region !== prev.region) regions.push(next.region.start);
    });
    await act(async () => {
      target.dispatchEvent(pointerEvent("pointerdown", 450, 1));
      target.dispatchEvent(pointerEvent("pointerdown", 750, 2));
      target.dispatchEvent(pointerEvent("pointermove", 300, 1));
      target.dispatchEvent(pointerEvent("pointermove", 900, 2));
      target.dispatchEvent(pointerEvent("pointerup", 900, 2));
      target.dispatchEvent(pointerEvent("pointermove", 400, 1));
      // Let the camera paint, then release at rest to exclude inertia.
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(regions).toEqual([]);
    await act(async () => {
      target.dispatchEvent(pointerEvent("pointerup", 400, 1));
      await vi.advanceTimersByTimeAsync(400);
    });
    // The pinch covers 1250–1750. At the new scale 100 pixels move 50 bases.
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 1200, end: 1700 });
    expect(regions).toEqual([1200]);
  });

  it("cancels a drag without fetching and restores the original keyboard targets", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2");
    const feature = svg.querySelector<SVGRectElement>('[data-testid="render-fast"]')!;
    const target = panTarget(svg);
    await drag(target, 600, 250);
    await act(() => vi.advanceTimersByTimeAsync(20));
    expect(feature.tabIndex).toBe(-1);
    await act(async () => {
      target.dispatchEvent(pointerEvent("pointercancel", 250));
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(feature.tabIndex).toBe(0);
    expect(browserStore.getState().region.start).toBe(1000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(contentX("fast")).toBe(MARGIN - 1000);
  });

  it("defers a cold spinner and never offers disjoint features", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2");
    held.add("slow");
    await act(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 8000, end: 9000 });
    });
    expect(svg.querySelector('[data-testid="render-slow"]')).toBeNull();
    expect(svg.querySelector('[data-track-id="slow"]')?.getAttribute("aria-busy")).toBe("true");
    expect(svg.querySelector("animateTransform")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(svg.querySelector("animateTransform")).not.toBeNull();
    await release("slow");
    expect(svg.querySelector("animateTransform")).toBeNull();
    expect(svg.querySelector('[data-testid="render-slow"]')).not.toBeNull();
  });

  it("zooms around the pointer and cannot overwrite an external region change", async () => {
    vi.useFakeTimers();
    const { browserStore, svg } = await mountBrowser("v2");
    const zoom = () =>
      svg.dispatchEvent(
        new WheelEvent("wheel", { clientX: 350, deltaY: -Math.log(2) / 0.0027, cancelable: true }),
      );
    await act(async () => {
      zoom();
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 1125, end: 1625 });
    const next = { chromosome: "chr1", start: 8000, end: 8100 };
    await act(async () => {
      zoom();
      await vi.advanceTimersByTimeAsync(48);
      browserStore.getState().setRegion(next);
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(browserStore.getState().region).toEqual(next);
    expect(contentX("fast")).toBe(MARGIN - 1000);
  });
});

function installSvgCoordinates(svg: SVGSVGElement) {
  const point = { x: 0, y: 0, matrixTransform: () => ({ x: point.x, y: point.y }) };
  Object.assign(svg, {
    createSVGPoint: () => point,
    getScreenCTM: () => ({ inverse: () => ({}) }),
  });
}

function installPointerCapture(element: SVGGElement) {
  let capturedPointerId: number | null = null;
  Object.assign(element, {
    hasPointerCapture: (pointerId: number) => capturedPointerId === pointerId,
    releasePointerCapture: () => {
      capturedPointerId = null;
    },
    setPointerCapture: (pointerId: number) => {
      capturedPointerId = pointerId;
    },
  });
}

function pointerEvent(type: string, clientX: number, pointerId = 1) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY: 0 });
  Object.defineProperties(event, {
    isPrimary: { value: pointerId === 1 },
    pointerId: { value: pointerId },
  });
  return event;
}
