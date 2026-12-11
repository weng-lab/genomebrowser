// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  vi.useRealTimers();
  if (root) {
    await act(async () => root?.unmount());
  }
  container?.remove();
  container = undefined;
  root = undefined;
});

describe("GenomeBrowser region windows", () => {
  it("does not render the old window at an enormous width during a large zoom", async () => {
    let resolveZoom!: (value: null) => void;
    const pendingZoom = new Promise<null>((resolve) => {
      resolveZoom = resolve;
    });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockImplementation(() => pendingZoom);
    const widths: number[] = [];
    const module = defineTrackModule({
      type: "zoom-render-test",
      configSchema: z.object({}),
      fetch,
      render: {
        full: ({ width }: { width: number }) => {
          widths.push(width);
          return <rect data-testid="zoom-data" width={width} />;
        },
      },
    });
    const browserStore = createBrowserStore({
      marginWidth: 50,
      assembly: { id: "test", chromosomes: { chr1: 2000000 } },
      region: { chromosome: "chr1", start: 500000, end: 600000 },
      trackWidth: 1000,
    });
    const trackStore = createTrackStore({
      modules: [module],
      tracks: [module.create({ base: { id: "track", title: "Track" }, config: {} })],
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      ),
    );
    expect(container.querySelector('[data-testid="zoom-data"]')).not.toBeNull();
    const initialRenders = widths.length;
    await act(async () => {
      browserStore.getState().zoom(0.001);
    });
    expect(container.querySelector('[data-testid="zoom-data"]')).toBeNull();
    expect(widths).toHaveLength(initialRenders);
    await act(async () => resolveZoom(null));
    expect(container.querySelector('[data-testid="zoom-data"]')).not.toBeNull();
    expect(widths.every((width) => width <= 3000)).toBe(true);
  });
  it("fetches bounded overscan windows at both chromosome boundaries", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => null);
    function Renderer({
      width,
      region,
      visibleRegion,
    }: {
      width: number;
      region: { start: number; end: number };
      visibleRegion: { start: number; end: number };
    }) {
      return (
        <rect
          data-testid="render-width"
          data-render-region={`${region.start}-${region.end}`}
          data-visible-region={`${visibleRegion.start}-${visibleRegion.end}`}
          width={width}
        />
      );
    }
    const module = defineTrackModule({
      type: "bounded-fetch-test",
      configSchema: z.object({}),
      fetch,
      render: { full: Renderer },
    });
    const track = module.create({ base: { id: "bounded", title: "Bounded" }, config: {} });
    const browserStore = createBrowserStore({
      marginWidth: 50,
      assembly: { id: "test", chromosomes: { chr1: 1_000 } },
      region: { chromosome: "chr1", start: 0, end: 100 },
      trackWidth: 100,
    });
    const trackStore = createTrackStore({ modules: [module], tracks: [track] });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        track: { base: { id: "bounded", display: "full" }, type: "bounded-fetch-test", config: {} },
        demand: {
          basePairDetail: true,
          assembly: browserStore.getState().assembly,
          visibleRegion: browserStore.getState().region,
          region: { chromosome: "chr1", start: 0, end: 200 },
          width: 200,
        },
      }),
    );
    const renderedTrack = container?.querySelector('[data-testid="render-width"]');
    expect(renderedTrack?.getAttribute("width")).toBe("200");
    expect(renderedTrack?.getAttribute("data-render-region")).toBe("0-200");
    expect(renderedTrack?.getAttribute("data-visible-region")).toBe("0-100");

    await act(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 400, end: 500 });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        track: { base: { id: "bounded", display: "full" }, type: "bounded-fetch-test", config: {} },
        demand: {
          basePairDetail: true,
          assembly: browserStore.getState().assembly,
          visibleRegion: browserStore.getState().region,
          region: { chromosome: "chr1", start: 300, end: 600 },
          width: 300,
        },
      }),
    );
    expect(container?.querySelector('[data-testid="render-width"]')?.getAttribute("width")).toBe(
      "300",
    );

    await act(async () => {
      browserStore.getState().setTrackWidth(200);
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        track: { base: { id: "bounded", display: "full" }, type: "bounded-fetch-test", config: {} },
        demand: {
          basePairDetail: true,
          assembly: browserStore.getState().assembly,
          visibleRegion: browserStore.getState().region,
          region: { chromosome: "chr1", start: 300, end: 600 },
          width: 600,
        },
      }),
    );
    expect(container?.querySelector('[data-testid="render-width"]')?.getAttribute("width")).toBe(
      "600",
    );
    const positionedGroups = container?.querySelectorAll<SVGGElement>(
      'g[transform="translate(-150,0)"]',
    );
    expect(
      Array.from(positionedGroups ?? []).some((group) =>
        group.querySelector('[data-testid="render-width"]'),
      ),
    ).toBe(true);

    await act(async () => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 900, end: 1_000 });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetch).toHaveBeenCalledTimes(4);
    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        track: { base: { id: "bounded", display: "full" }, type: "bounded-fetch-test", config: {} },
        demand: {
          basePairDetail: true,
          assembly: browserStore.getState().assembly,
          visibleRegion: browserStore.getState().region,
          region: { chromosome: "chr1", start: 800, end: 1_000 },
          width: 400,
        },
      }),
    );
  });

  it("stops a drag at the chromosome edge instead of shortening the view", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => null);
    function Renderer({ width }: { width: number }) {
      return <rect data-testid="render-width" width={width} />;
    }
    const module = defineTrackModule({
      type: "unchanged-window-test",
      configSchema: z.object({}),
      fetch,
      render: { full: Renderer },
    });
    const track = module.create({ base: { id: "unchanged", title: "Unchanged" }, config: {} });
    const browserStore = createBrowserStore({
      marginWidth: 50,
      assembly: { id: "test", chromosomes: { chr1: 1_000 } },
      region: { chromosome: "chr1", start: 0, end: 1_000 },
      trackWidth: 100,
    });
    const trackStore = createTrackStore({ modules: [module], tracks: [track] });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const svg = requiredElement<SVGSVGElement>("#browserSVG");
    installSvgCoordinates(svg);
    const panTarget = Array.from(svg.querySelectorAll<SVGGElement>("g")).find(
      (group) => group.style.cursor === "grab",
    );
    if (!panTarget) {
      throw new Error("Expected a pannable track group");
    }
    installPointerCapture(panTarget);

    await act(async () => {
      panTarget.dispatchEvent(pointerEvent("pointerdown", 50));
      panTarget.dispatchEvent(pointerEvent("pointermove", 70));
      panTarget.dispatchEvent(pointerEvent("pointerup", 70));
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    // The whole chromosome is already visible, so the drag cannot move at all.
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 0, end: 1_000 });
    expect(fetch).toHaveBeenCalledOnce();
    expect(container?.querySelector('[role="status"]')).toBeNull();
    expect(container?.querySelector('[data-testid="render-width"]')?.getAttribute("width")).toBe(
      "100",
    );
  });

  it("restarts a pending fetch when its render width changes", async () => {
    vi.useFakeTimers();
    const request = createDeferred<null>();
    const fetch = vi.fn(() => request.promise);
    function Renderer({ width }: { width: number }) {
      return <rect data-testid="render-width" width={width} />;
    }
    const module = defineTrackModule({
      type: "pending-resize-test",
      configSchema: z.object({}),
      fetch,
      render: { full: Renderer },
    });
    const track = module.create({ base: { id: "pending", title: "Pending" }, config: {} });
    const browserStore = createBrowserStore({
      marginWidth: 50,
      assembly: { id: "test", chromosomes: { chr1: 1_000 } },
      region: { chromosome: "chr1", start: 100, end: 200 },
      trackWidth: 100,
    });
    const trackStore = createTrackStore({ modules: [module], tracks: [track] });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      ),
    );
    expect(fetch).toHaveBeenCalledOnce();

    await act(async () => browserStore.getState().setTrackWidth(200));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetch).toHaveBeenCalledTimes(2);

    await act(async () => request.resolve(null));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(container?.querySelector('[data-testid="render-width"]')?.getAttribute("width")).toBe(
      "600",
    );
  });
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function requiredElement<E extends Element>(selector: string) {
  const element = container?.querySelector<E>(selector);
  if (!element) {
    throw new Error(`Element not found: ${selector}`);
  }
  return element;
}

function installSvgCoordinates(svg: SVGSVGElement) {
  const point = {
    x: 0,
    y: 0,
    matrixTransform: () => ({ x: point.x, y: point.y }),
  };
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

function pointerEvent(type: string, clientX: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY: 0 });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  return event;
}
