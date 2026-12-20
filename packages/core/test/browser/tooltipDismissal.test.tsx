// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
  useTooltip,
} from "../../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function Renderer() {
  const tooltip = useTooltip<string, Record<string, never>>();
  return (
    <rect
      data-item=""
      width={100}
      height={16}
      onMouseMove={(event) => tooltip.show("Feature", event)}
      onMouseLeave={tooltip.hide}
    />
  );
}
const fetchData = vi.fn<() => Promise<null>>().mockResolvedValue(null);
const module = defineTrackModule<string>()({
  type: "tooltip-dismissal",
  configSchema: z.object({}),
  fetch: fetchData,
  render: { full: Renderer },
  tooltipComponent: ({ item }) => <text>{item} details</text>,
});
const originalBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, "getBBox");
let root: Root;
let container: HTMLDivElement;
let store: ReturnType<typeof createTrackStore>;
let browser: ReturnType<typeof createBrowserStore>;

beforeEach(async () => {
  vi.useFakeTimers();
  Object.defineProperty(SVGElement.prototype, "getBBox", {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 120, height: 24 }),
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(10, 10, 24, 24),
  );
  store = createTrackStore({
    modules: [module],
    tracks: [module.create({ base: { id: "one", title: "One", height: 16 }, config: {} })],
  });
  browser = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10000 } },
    region: { chromosome: "chr1", start: 1000, end: 2000 },
    trackWidth: 600,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(<GenomeBrowser sizing="fixed" browserStore={browser} trackStore={store} />),
  );
  const point = { x: 0, y: 0, matrixTransform: () => ({ x: point.x, y: point.y }) };
  Object.assign(container.querySelector("svg")!, {
    createSVGPoint: () => point,
    getScreenCTM: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: () => ({}) }),
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
  if (originalBBox) Object.defineProperty(SVGElement.prototype, "getBBox", originalBBox);
  else Reflect.deleteProperty(SVGElement.prototype, "getBBox");
});

async function hoverData() {
  await act(async () =>
    container
      .querySelector("[data-item]")!
      .dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 100, clientY: 20 })),
  );
}
async function advance(ms = 20) {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
}
function dismiss(reason: string) {
  if (reason === "blur") window.dispatchEvent(new Event("blur"));
  else if (reason === "Escape")
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  else document.dispatchEvent(new MouseEvent(reason, { bubbles: true }));
}

it.each(["pointerdown", "contextmenu", "blur", "Escape"])(
  "dismisses visible data tooltips on %s and permits fresh hovering",
  async (reason) => {
    await hoverData();
    await advance();
    expect(document.body.textContent).toContain("Feature details");
    await act(async () => dismiss(reason));
    expect(document.querySelector("[data-genomebrowser-tooltip-overlay]")).toBeNull();
    await hoverData();
    await advance();
    expect(document.body.textContent).toContain("Feature details");
  },
);

it.each(["pointerdown", "contextmenu", "blur", "Escape"])(
  "cancels a queued data tooltip on %s",
  async (reason) => {
    await hoverData();
    await act(async () => dismiss(reason));
    await advance();
    expect(document.querySelector("[data-genomebrowser-tooltip-overlay]")).toBeNull();
  },
);

it("adds no global dismissal listeners when tracks and controls mount", async () => {
  const documentListeners = vi.spyOn(document, "addEventListener");
  const windowListeners = vi.spyOn(window, "addEventListener");
  await act(async () =>
    store
      .getState()
      .addTrack(module.create({ base: { id: "two", title: "Two", height: 16 }, config: {} })),
  );
  expect(container.querySelector('[aria-label="Actions for track Two"]')).not.toBeNull();
  expect(documentListeners.mock.calls.filter(([name]) => name === "contextmenu")).toEqual([]);
  expect(windowListeners.mock.calls.filter(([name]) => name === "blur")).toEqual([]);
});

it("discards data tooltip content when its renderer context changes", async () => {
  await hoverData();
  await advance();
  expect(document.body.textContent).toContain("Feature details");
  await act(async () => store.getState().updateTrack("one", { base: { color: "#ff0000" } }));
  expect(document.querySelector("[data-genomebrowser-tooltip-overlay]")).toBeNull();
});

it.each(["visible", "queued"])(
  "dismisses a %s tooltip when the host navigates and v2 retains the same feature",
  async (phase) => {
    await act(async () =>
      root.render(
        <GenomeBrowser engine="v2" sizing="fixed" browserStore={browser} trackStore={store} />,
      ),
    );
    const feature = container.querySelector("[data-item]")!;
    const tooltip = () =>
      document.querySelector("[data-genomebrowser-tooltip-overlay]")?.textContent;
    await hoverData();
    if (phase === "visible") await advance();
    expect(tooltip()).toBe(phase === "visible" ? "Feature details" : undefined);
    fetchData.mockImplementationOnce(
      () =>
        new Promise<null>((resolve) => {
          setTimeout(() => resolve(null), 100);
        }),
    );
    await act(async () => {
      browser.getState().setRegion({ chromosome: "chr1", start: 1250, end: 1750 });
    });
    expect(container.querySelector("[data-item]")).toBe(feature);
    expect(feature.closest("[data-track-pending]")).not.toBeNull();
    expect(tooltip()).toBeUndefined();
    await advance();
    expect(tooltip()).toBeUndefined();
    await advance(100);
    expect(feature.closest("[data-track-pending]")).toBeNull();
    await hoverData();
    await advance();
    expect(tooltip()).toContain("Feature details");
  },
);

it("dismisses control tooltips on window blur without reopening until a fresh hover", async () => {
  const button = container.querySelector('[aria-label="Actions for track One"]')!;
  await act(async () => button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
  await advance(150);
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Actions for One");
  await act(async () => window.dispatchEvent(new Event("blur")));
  await advance(250);
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
  await act(async () => {
    button.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    button.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });
  await advance(150);
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Actions for One");
});

it("cancels a control hint that is still waiting to open when focus is lost", async () => {
  const button = container.querySelector('[aria-label="Actions for track One"]')!;
  await act(async () => {
    button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    window.dispatchEvent(new Event("blur"));
  });
  await advance(250);
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
});

it("supports fresh keyboard hints and dismisses them when the pointer moves elsewhere", async () => {
  const button = container.querySelector<HTMLButtonElement>(
    '[aria-label="Actions for track One"]',
  )!;
  await act(async () => window.dispatchEvent(new Event("blur")));
  await act(async () => {
    button.focus();
    button.dispatchEvent(new KeyboardEvent("keyup", { key: "Tab", bubbles: true }));
  });
  await advance(150);
  expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Actions for One");
  await act(async () => document.dispatchEvent(new MouseEvent("pointermove", { bubbles: true })));
  await advance(250);
  expect(document.querySelector('[role="tooltip"]')).toBeNull();
});
