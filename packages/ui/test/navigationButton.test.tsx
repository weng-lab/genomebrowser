// @vitest-environment jsdom

import { createBrowserStore } from "@weng-lab/genomebrowser";
import type { BrowserStoreInstance, GenomicRegion } from "@weng-lab/genomebrowser";
import { act, Profiler } from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { NavigationButton } from "../src/lib";
import type { NavigationAction } from "../src/lib";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const assembly = { id: "test", chromosomes: { chr1: 100, chr2: 200 } };

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
});

describe("NavigationButton", () => {
  it("pans from the latest region with signed, rounded shifts", () => {
    const browserStore = createTestStore({ chromosome: "chr1", start: 10, end: 13 });
    mountButton(browserStore, { type: "pan", fraction: 0.5 }, "Move");
    clickButton();
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 12, end: 15 });

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 40, end: 43 });
    });
    renderButton(browserStore, { type: "pan", fraction: -0.1 }, "Move");
    clickButton();
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 39, end: 42 });
  });

  it("preserves the viewport span while clamping pan movement to chromosome bounds", () => {
    const browserStore = createTestStore({ chromosome: "chr1", start: 5, end: 25 });
    mountButton(browserStore, { type: "pan", fraction: -1 }, "Move left");

    clickButton();

    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 0, end: 20 });
  });

  it("zooms in and back out around the latest viewport center", () => {
    const browserStore = createTestStore({ chromosome: "chr1", start: 10, end: 30 });
    mountButton(browserStore, { type: "zoom", factor: 0.5 }, "Zoom");

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 40, end: 80 });
    });
    clickButton();

    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 50, end: 70 });

    renderButton(browserStore, { type: "zoom", factor: 2 }, "Zoom out");
    clickButton();
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 40, end: 80 });
  });

  it("moves its availability subscription and activation target when the store is replaced", () => {
    const firstStore = createTestStore({ chromosome: "chr1", start: 80, end: 100 });
    const secondStore = createTestStore({ chromosome: "chr1", start: 50, end: 70 });
    mountButton(firstStore, { type: "pan", fraction: 0.5 }, "Move");
    expect(getButton().disabled).toBe(true);

    renderButton(secondStore, { type: "pan", fraction: 0.5 }, "Move");
    expect(getButton().disabled).toBe(false);

    act(() => {
      secondStore.getState().setRegion({ chromosome: "chr1", start: 80, end: 100 });
    });
    expect(getButton().disabled).toBe(true);

    act(() => {
      secondStore.getState().setRegion({ chromosome: "chr1", start: 50, end: 70 });
    });
    expect(getButton().disabled).toBe(false);
    clickButton();

    expect(firstStore.getState().region).toEqual({ chromosome: "chr1", start: 80, end: 100 });
    expect(secondStore.getState().region).toEqual({ chromosome: "chr1", start: 60, end: 80 });
  });

  it("uses coarse region boundaries and consumer state to disable navigation", () => {
    const browserStore = createTestStore({ chromosome: "chr1", start: 0, end: 20 });
    mountButton(browserStore, { type: "pan", fraction: -0.5 }, "Navigate");
    expect(getButton().disabled).toBe(true);

    renderButton(browserStore, { type: "pan", fraction: 0.5 }, "Navigate");
    expect(getButton().disabled).toBe(false);

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 80, end: 100 });
    });
    renderButton(browserStore, { type: "pan", fraction: -0.5 }, "Navigate");
    expect(getButton().disabled).toBe(false);

    renderButton(browserStore, { type: "pan", fraction: 0.5 }, "Navigate");
    expect(getButton().disabled).toBe(true);

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 0, end: 100 });
    });
    renderButton(browserStore, { type: "zoom", factor: 2 }, "Navigate");
    expect(getButton().disabled).toBe(true);

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 20, end: 21 });
    });
    renderButton(browserStore, { type: "zoom", factor: 0.5 }, "Navigate");
    expect(getButton().disabled).toBe(true);

    renderButton(browserStore, { type: "zoom", factor: 1.0001 }, "Navigate");
    expect(getButton().disabled).toBe(false);

    renderButton(browserStore, { type: "pan", fraction: 0.5 }, "Navigate", true);
    expect(getButton().disabled).toBe(true);
  });

  it.each<NavigationAction>([
    { type: "pan", fraction: 0 },
    { type: "pan", fraction: Number.NaN },
    { type: "pan", fraction: Number.POSITIVE_INFINITY },
    { type: "zoom", factor: 0 },
    { type: "zoom", factor: -1 },
    { type: "zoom", factor: 1 },
    { type: "zoom", factor: Number.NaN },
    { type: "zoom", factor: Number.POSITIVE_INFINITY },
  ])("disables the invalid declaration $type", (action) => {
    const browserStore = createTestStore();
    mountButton(browserStore, action, "Navigate");

    expect(getButton().disabled).toBe(true);
    clickButton();
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 20, end: 40 });
  });

  it("disables invalid store regions without attempting navigation", () => {
    const browserStore = createTestStore();
    browserStore.setState({ region: { chromosome: "chr1", start: -1, end: 20 } });
    mountButton(browserStore, { type: "pan", fraction: 0.5 }, "Navigate");

    expect(getButton().disabled).toBe(true);
    clickButton();
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: -1, end: 20 });
  });

  it("generates concise direction names and honors explicit accessible names", () => {
    const browserStore = createTestStore();
    mountButton(browserStore, { type: "pan", fraction: -0.5 }, <span aria-hidden="true">←</span>);
    expect(getButton().getAttribute("aria-label")).toBe("Pan left");

    renderButton(browserStore, { type: "pan", fraction: 0.5 }, "Custom child");
    expect(getButton().getAttribute("aria-label")).toBe("Pan right");

    renderButton(browserStore, { type: "zoom", factor: 0.5 }, "Custom child");
    expect(getButton().getAttribute("aria-label")).toBe("Zoom in");

    renderButton(browserStore, { type: "zoom", factor: 2 }, "Custom child");
    expect(getButton().getAttribute("aria-label")).toBe("Zoom out");

    render(
      <NavigationButton
        action={{ type: "zoom", factor: 2 }}
        aria-label="Show more context"
        browserStore={browserStore}
      >
        Custom child
      </NavigationButton>,
    );
    expect(getButton().getAttribute("aria-label")).toBe("Show more context");

    render(
      <>
        <span id="navigation-name">Move along chromosome</span>
        <NavigationButton
          action={{ type: "pan", fraction: 0.5 }}
          aria-labelledby="navigation-name"
          browserStore={browserStore}
        >
          Custom child
        </NavigationButton>
      </>,
    );
    expect(getButton().hasAttribute("aria-label")).toBe(false);
    expect(getButton().getAttribute("aria-labelledby")).toBe("navigation-name");
  });

  it("does not rerender for unrelated store updates but reacts to region availability", () => {
    const browserStore = createTestStore();
    let renderCount = 0;
    mount(
      <Profiler id="navigation" onRender={() => renderCount++}>
        <NavigationButton action={{ type: "pan", fraction: -0.5 }} browserStore={browserStore}>
          Move
        </NavigationButton>
      </Profiler>,
    );
    const initialRenderCount = renderCount;

    act(() => {
      browserStore.getState().setTrackWidth(640);
    });
    expect(renderCount).toBe(initialRenderCount);

    act(() => {
      browserStore.getState().setRegion({ chromosome: "chr1", start: 0, end: 20 });
    });
    expect(renderCount).toBeGreaterThan(initialRenderCount);
    expect(getButton().disabled).toBe(true);
  });
});

function createTestStore(region: GenomicRegion = { chromosome: "chr1", start: 20, end: 40 }) {
  return createBrowserStore({ assembly, region });
}

function mountButton(
  browserStore: BrowserStoreInstance,
  action: NavigationAction,
  children: ReactNode,
  disabled = false,
) {
  mount(
    <NavigationButton action={action} browserStore={browserStore} disabled={disabled}>
      {children}
    </NavigationButton>,
  );
}

function renderButton(
  browserStore: BrowserStoreInstance,
  action: NavigationAction,
  children: ReactNode,
  disabled = false,
) {
  render(
    <NavigationButton action={action} browserStore={browserStore} disabled={disabled}>
      {children}
    </NavigationButton>,
  );
}

function mount(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  render(node);
}

function render(node: ReactNode) {
  act(() => root?.render(node));
}

function getButton() {
  const button = container?.querySelector<HTMLButtonElement>("button");
  if (!button) {
    throw new Error("Could not find navigation button");
  }
  return button;
}

function clickButton() {
  act(() => getButton().click());
}
