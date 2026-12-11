// @vitest-environment jsdom

import { renderWithProbe } from "@weng-lab/render-probe";
import type { Probe } from "@weng-lab/render-probe";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function Renderer({ id, color }: { id: string; color: string }) {
  return <rect data-track-renderer={id} fill={color} />;
}

const module = defineTrackModule({
  type: "track-stack-subscription-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: Renderer },
});

let container: HTMLDivElement | undefined;
let root: Root | undefined;
let probe: Probe | undefined;

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
  }
  container?.remove();
  container = undefined;
  root = undefined;
  probe?.unmount();
  probe = undefined;
});

describe("TrackStack subscriptions", () => {
  it("renders updated pin order and disables dragging only for pinned rows", async () => {
    const useTrackStore = createStore();
    useTrackStore.getState().setPinnedTrackIds(["second"]);
    await renderBrowser(useTrackStore);
    expect(renderedIds()).toEqual(["second", "first"]);
    expect(trackRow("second").getAttribute("transform")).toBe("translate(0,0)");
    expect(trackRow("second").querySelector('rect[style*="cursor: default"]')).not.toBeNull();
    expect(trackRow("first").querySelector('rect[style*="cursor: grab"]')).not.toBeNull();

    await mutate(() => {
      useTrackStore.getState().setPinnedTrackIds(["first", "second"]);
    });
    expect(renderedIds()).toEqual(["first", "second"]);
    await mutate(() => {
      useTrackStore.getState().reorderTracks(["second", "first"]);
    });
    expect(renderedIds()).toEqual(["first", "second"]);
    await mutate(() => {
      useTrackStore.getState().setPinnedTrackIds([]);
    });
    expect(trackRow("first").querySelector('rect[style*="cursor: grab"]')).not.toBeNull();
    expect(trackRow("second").querySelector('rect[style*="cursor: grab"]')).not.toBeNull();
  });

  it.each(["mouse", "touch"])(
    "keeps %s drag previews and drops below pins and ignores a stale drag after pin changes",
    async (pointerType) => {
      const useTrackStore = createStore();
      useTrackStore.getState().addTrack(createTrack("third", 20));
      useTrackStore.getState().setPinnedTrackIds(["first"]);
      await renderBrowser(useTrackStore);
      const point = { x: 0, y: 0, matrixTransform: () => ({ x: point.x, y: point.y }) };
      Object.assign(browserSvg(), {
        createSVGPoint: () => point,
        getScreenCTM: () => ({ inverse: () => ({}) }),
      });
      const startDrag = async (id: string) => {
        const handle = trackRow(id).querySelector('rect[style*="cursor: grab"]');
        if (!handle) {
          throw new Error("Drag handle not found");
        }
        await mutate(() => {
          const row = trackRow(id);
          const y = Number(row.getAttribute("transform")!.match(/translate\(0,([^)]+)\)/)![1]);
          handle.dispatchEvent(
            pointerEvent(
              "pointerdown",
              y + Number(row.getAttribute("data-track-height")) / 2,
              pointerType,
            ),
          );
        });
      };
      const edgeBelowPins = Number(trackRow("first").getAttribute("data-track-height")) + 1;
      const move = () =>
        document.dispatchEvent(pointerEvent("pointermove", edgeBelowPins, pointerType));
      const drop = () =>
        document.dispatchEvent(pointerEvent("pointerup", edgeBelowPins, pointerType));
      await startDrag("third");
      expect(document.querySelector("[data-track-drag-overlay]")).toBeNull();
      await mutate(move);
      expect(document.querySelector("[data-track-drop-preview]")).not.toBeNull();
      expect(trackRow("first").getAttribute("transform")).toBe("translate(0,0)");
      await mutate(drop);
      expect(useTrackStore.getState().order).toEqual(["first", "third", "second"]);

      await startDrag("second");
      await mutate(move);
      await mutate(() => {
        document.dispatchEvent(pointerEvent("pointercancel", edgeBelowPins, pointerType));
      });
      expect(useTrackStore.getState().order).toEqual(["first", "third", "second"]);
      expect(document.querySelector("[data-track-drag-overlay]")).toBeNull();

      await startDrag("second");
      await mutate(move);
      await mutate(() => {
        useTrackStore.getState().setPinnedTrackIds(["second", "first"]);
      });
      await mutate(drop);
      expect(useTrackStore.getState().order).toEqual(["second", "first", "third"]);
      expect(renderedIds()).toEqual(["second", "first", "third"]);
    },
  );

  it("rerenders only the addressed production row when its presentation changes", async () => {
    const useTrackStore = createStore();
    probe = await renderWithProbe(
      <GenomeBrowser sizing="fixed" browserStore={createBrowser()} trackStore={useTrackStore} />,
    );

    const report = await probe.measure(() => {
      expect(useTrackStore.getState().updateTrack("first", { base: { color: "#123456" } })).toEqual(
        { ok: true },
      );
    });

    const renderedInstances = (name: string) =>
      report.why(name).map(({ instance, renders }) => ({ instance, renders }));
    expect(renderedInstances("TrackControls")).toEqual([
      { instance: "TrackControls#first/compact", renders: 1 },
    ]);
    expect(renderedInstances("Renderer")).toEqual([{ instance: "Renderer#first", renders: 1 }]);
    expect(document.querySelector('[data-track-renderer="first"]')?.getAttribute("fill")).toBe(
      "#123456",
    );
  });

  it("updates total height, row positions, membership, replacement, and order", async () => {
    const useTrackStore = createStore();
    await renderBrowser(useTrackStore);

    expect(browserSvg().getAttribute("viewBox")).toBe("0 0 1100 80");
    expect(trackRow("second").getAttribute("transform")).toBe("translate(0,35)");

    await mutate(() =>
      expect(useTrackStore.getState().updateTrack("first", { base: { height: 35 } })).toEqual({
        ok: true,
      }),
    );
    expect(browserSvg().getAttribute("viewBox")).toBe("0 0 1100 95");
    expect(trackRow("second").getAttribute("transform")).toBe("translate(0,50)");

    await mutate(() =>
      expect(useTrackStore.getState().addTrack(createTrack("third", 15))).toEqual({ ok: true }),
    );
    expect(renderedIds()).toEqual(["first", "second", "third"]);

    await mutate(() =>
      expect(useTrackStore.getState().removeTrack("second")).toEqual({ ok: true }),
    );
    expect(renderedIds()).toEqual(["first", "third"]);

    await mutate(() =>
      expect(
        useTrackStore
          .getState()
          .setTracks([createTrack("replacement", 25), createTrack("third", 15)]),
      ).toEqual({ ok: true }),
    );
    expect(renderedIds()).toEqual(["replacement", "third"]);

    await mutate(() =>
      expect(useTrackStore.getState().reorderTracks(["third", "replacement"])).toEqual({
        ok: true,
      }),
    );
    expect(renderedIds()).toEqual(["third", "replacement"]);
    expect(trackRow("third").getAttribute("transform")).toBe("translate(0,0)");
    expect(trackRow("replacement").getAttribute("transform")).toBe("translate(0,30)");
  });
});

function createStore() {
  return createTrackStore({
    modules: [module],
    tracks: [createTrack("first", 20), createTrack("second", 30)],
  });
}

function createTrack(id: string, height: number) {
  return module.create({ base: { id, title: id, height }, config: {} });
}

function createBrowser() {
  return createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 1_000 } },
    region: { chromosome: "chr1", start: 0, end: 100 },
    marginWidth: 100,
    trackWidth: 1_000,
    titleSize: 10,
  });
}

async function renderBrowser(useTrackStore: ReturnType<typeof createStore>) {
  const useBrowserStore = createBrowser();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <GenomeBrowser sizing="fixed" browserStore={useBrowserStore} trackStore={useTrackStore} />,
    );
    await flushEffects();
  });
}

async function mutate(mutation: () => void) {
  await act(async () => {
    mutation();
    await flushEffects();
  });
}

async function flushEffects() {
  await Promise.resolve();
  await Promise.resolve();
}

function browserSvg() {
  const element = container?.querySelector<SVGSVGElement>("#browserSVG");
  if (!element) {
    throw new Error("Browser SVG not found");
  }
  return element;
}

function trackRow(id: string) {
  const title = Array.from(container?.querySelectorAll("text") ?? []).find(
    (element) => element.textContent === `${id} (full)`,
  );
  const row = title?.closest('g[transform^="translate(0,"]');
  if (!row) {
    throw new Error(`Track row not found: ${id}`);
  }
  return row;
}

function renderedIds() {
  return Array.from(container?.querySelectorAll("[data-track-renderer]") ?? []).map((element) =>
    element.getAttribute("data-track-renderer"),
  );
}

function pointerEvent(type: string, clientY: number, pointerType: string) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
  Object.assign(event, { pointerId: 1, isPrimary: true, pointerType });
  return event;
}
