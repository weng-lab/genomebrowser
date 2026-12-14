// @vitest-environment jsdom

import { createBrowserContextValue } from "./createBrowserContextValue";

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { idleDataSource } from "./idleDataSource";
import { BrowserContext } from "../../src/browser/state/browserContextState";
import { createSettingsStore } from "../../src/browser/state/settingsStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { TrackDragProvider } from "../../src/browser/track-row/reorder/TrackDragProvider";
import { TrackFrame } from "../../src/browser/track-row/frame/TrackFrame";
import { TrackStackContext } from "../../src/browser/track-row/trackStackContext";
import { hg38 } from "../../src/genome/presets";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const marginWidth = 120;
const trackWidth = 500;
const module = defineTrackModule({
  type: "frame-hover-test",
  configSchema: z.object({}),
  fetch: async () => null,
  settingsComponent: () => null,
  render: { full: () => null },
});
const track = module.create({ base: { id: "test", title: "Test track" }, config: {} });

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
  }
  container?.remove();
  container = undefined;
  root = undefined;
});

describe("track frame hover highlight", () => {
  it("shows only while the pointer is within the left margin", async () => {
    const onDataHover = vi.fn();
    const onDragPointerDown = vi.fn();
    const settingsStore = createSettingsStore();
    await renderFrame({ onDataHover, onDragPointerDown, settingsStore });

    const margin = marginRect();
    const title = requiredElement("text");
    const data = requiredElement('[data-testid="data-area"]');
    const settingsControl = requiredElement(
      '[aria-label="Settings for Test track"]',
      margin.parentElement,
    );
    if (!settingsControl) {
      throw new Error("Settings control not found");
    }

    expect(title.textContent).toBe("Test track (full)");
    expect(highlight()).toBeNull();

    // The DOM's own enter and leave on the controls, which jsdom does not derive from
    // over and out, so a portal popup, outside them in the DOM, ends the hover.
    const controls = margin.parentElement;
    if (!controls) {
      throw new Error("Controls not found");
    }
    await dispatchMouse(controls, "mouseenter");
    expect(highlight()?.style.pointerEvents).toBe("none");

    await dispatchMouse(settingsControl, "mouseover", margin);
    expect(highlight()).not.toBeNull();

    await dispatchMouse(controls, "mouseleave");
    expect(highlight()).toBeNull();

    await dispatchMouse(data, "mousemove");
    expect(onDataHover).toHaveBeenCalledOnce();
    expect(highlight()).toBeNull();

    await dispatchMouse(margin, "pointerdown");
    expect(onDragPointerDown).toHaveBeenCalledOnce();

    await dispatchMouse(settingsControl, "mousedown");
    await dispatchMouse(settingsControl, "click");
    expect(onDragPointerDown).toHaveBeenCalledOnce();
    expect(settingsStore.getState()).toMatchObject({ trackId: track.base.id });
    // Its settings window is open, so the track stays shaded until it closes.
    expect(highlight()).not.toBeNull();
    await act(async () => settingsStore.getState().closeSettings());
    expect(highlight()).toBeNull();
  });
});

async function renderFrame({
  onDataHover,
  onDragPointerDown,
  settingsStore = createSettingsStore(),
}: {
  onDataHover?: () => void;
  onDragPointerDown?: (event: React.PointerEvent<SVGRectElement>) => void;
  settingsStore?: ReturnType<typeof createSettingsStore>;
}) {
  const browserStore = createBrowserStore({
    assembly: hg38,
    region: { chromosome: "chr1", start: 1, end: 100 },
  });
  const trackStore = createTrackStore({ modules: [module], tracks: [track] });
  const stack = {
    marginWidth,
    gutterWidth: 0,
    trackWidth,
    titleSize: 12,
    registerContentGroup: () => () => {},
    panDrag: {
      isDragging: () => false,
      subscribeEnd: () => () => {},
      onPointerDown: () => false,
      onPointerMove: () => {},
      onPointerUp: () => {},
      onPointerCancel: () => {},
      onLostPointerCapture: () => {},
      onClickCapture: () => {},
    },
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  await act(async () =>
    root?.render(
      <BrowserContext.Provider
        value={{
          ...createBrowserContextValue(browserStore, trackStore, idleDataSource),
          settingsStore,
        }}
      >
        <TrackDragProvider>
          <svg>
            <TrackStackContext.Provider value={stack}>
              <TrackFrame
                track={track}
                y={0}
                contentX={marginWidth}
                contentWidth={trackWidth}
                limitsDrag={false}
                onDragPointerDown={onDragPointerDown}
              >
                <rect
                  data-testid="data-area"
                  width={trackWidth}
                  height={track.base.height}
                  onMouseMove={onDataHover}
                />
              </TrackFrame>
            </TrackStackContext.Provider>
          </svg>
        </TrackDragProvider>
      </BrowserContext.Provider>,
    ),
  );
}

function marginRect() {
  return requiredElement('[data-track-drag-handle="test"]');
}

function highlight() {
  return container?.querySelector<SVGRectElement>('rect[fill-opacity="0.25"]') ?? null;
}

function requiredElement<E extends Element = SVGElement>(
  selector: string,
  parent: ParentNode | null | undefined = container,
) {
  const element = parent?.querySelector<E>(selector);
  if (!element) {
    throw new Error(`Element not found: ${selector}`);
  }
  return element;
}

async function dispatchMouse(element: Element, type: string, relatedTarget?: EventTarget) {
  const bubbles = type !== "mouseenter" && type !== "mouseleave";
  await act(async () => element.dispatchEvent(new MouseEvent(type, { bubbles, relatedTarget })));
}
