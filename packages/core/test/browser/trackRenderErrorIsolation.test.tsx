// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { hg38 } from "../../src/genome/presets";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const trackRenderErrorPrefix = "[genomebrowser] Track render error";
const renderError = new Error("private renderer exception");

function ThrowingRenderer(): never {
  throw renderError;
}

function HealthyRenderer() {
  return <rect data-testid="healthy-renderer" width={100} height={20} />;
}

const throwingModule = defineTrackModule({
  type: "throwing-render-test",
  configSchema: z.object({ secret: z.string() }),
  fetch: async () => ({ privateData: "private fetched data" }),
  render: { full: ThrowingRenderer },
  settingsComponent: () => null,
});

const healthyModule = defineTrackModule({
  type: "healthy-render-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: HealthyRenderer },
});

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  if (root) {
    await act(async () => root?.unmount());
  }
  container?.remove();
  container = undefined;
  root = undefined;
  vi.restoreAllMocks();
});

describe("track render error isolation", () => {
  it("contains a throwing renderer within its track frame and logs safe context", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const brokenTrack = throwingModule.create({
      base: {
        id: "broken-track",
        title: "Broken track",
        height: 64,
      },
      config: { secret: "private track config" },
    });
    const healthyTrack = healthyModule.create({
      base: {
        id: "healthy-track",
        title: "Healthy track",
        height: 48,
      },
      config: {},
    });
    const useBrowserStore = createBrowserStore({
      assembly: hg38,
      region: { chromosome: "chr1", start: 1, end: 1000 },
      marginWidth: 120,
      trackWidth: 500,
      titleSize: 12,
    });
    const useTrackStore = createTrackStore({
      modules: [throwingModule, healthyModule],
      tracks: [brokenTrack, healthyTrack],
    });

    await render(
      <GenomeBrowser sizing="fixed" browserStore={useBrowserStore} trackStore={useTrackStore} />,
    );

    const svg = requiredElement<SVGSVGElement>("#browserSVG");
    const fallbackText = requiredText("Error — Track unavailable: Broken track");
    const brokenTitle = requiredText("Broken track (full)");
    const brokenFrame = brokenTitle.closest('g[transform^="translate(0,"]');
    if (!brokenFrame) {
      throw new Error("Broken track frame not found");
    }

    expect(container?.textContent).not.toContain(renderError.message);
    expect(requiredElement('[data-testid="healthy-renderer"]')).toBeTruthy();
    expect(requiredText("Healthy track (full)")).toBeTruthy();
    expect(brokenFrame.getAttribute("transform")).toBe("translate(0,0)");
    expect(brokenFrame.querySelector('rect[x="120"][y="0"][height="81"]')).toBeTruthy();
    expect(brokenFrame.querySelectorAll('svg[viewBox="0 0 24 24"]')).toHaveLength(3);
    expect(brokenFrame.querySelector("g[clip-path]")?.contains(fallbackText)).toBe(true);
    expect(fallbackText.tagName).toBe("text");
    expect(fallbackText.getAttribute("x")).toBe("250");
    expect(fallbackText.parentElement?.querySelector("rect")?.getAttribute("y")).toBe("25");
    expect(
      requiredText("Healthy track (full)")
        .closest('g[transform^="translate(0,"]')
        ?.getAttribute("transform"),
    ).toBe("translate(0,81)");
    expect(svg.getAttribute("viewBox")).toBe("0 0 620 146");
    expect(svg.querySelector('rect[x="120"][width="500"][height="146"]')).toBeTruthy();

    await act(async () => useBrowserStore.getState().zoom(0.5));
    expect(useBrowserStore.getState().region).toEqual({ chromosome: "chr1", start: 251, end: 751 });
    expect(requiredElement("#browserSVG")).toBe(svg);
    expect(requiredElement('[data-testid="healthy-renderer"]')).toBeTruthy();
    expect(requiredText("Error — Track unavailable: Broken track")).toBeTruthy();

    const customLog = consoleError.mock.calls.find(
      ([message]) => message === trackRenderErrorPrefix,
    );
    expect(customLog?.[1]).toEqual({
      track: {
        id: "broken-track",
        type: "throwing-render-test",
        display: "full",
        title: "Broken track",
      },
      error: renderError,
      componentStack: expect.stringContaining("ThrowingRenderer"),
    });
    expect(JSON.stringify(customLog?.[1])).not.toContain("private track config");
    expect(JSON.stringify(customLog?.[1])).not.toContain("private fetched data");
  });
});

async function render(children: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(children);
    await Promise.resolve();
    await Promise.resolve();
  });
}

function requiredText(content: string) {
  const element = Array.from(container?.querySelectorAll("text") ?? []).find(
    (candidate) => candidate.textContent === content,
  );
  if (!element) {
    throw new Error(`Text not found: ${content}`);
  }
  return element;
}

function requiredElement<E extends Element = Element>(selector: string) {
  const element = container?.querySelector<E>(selector);
  if (!element) {
    throw new Error(`Element not found: ${selector}`);
  }
  return element;
}
