// @vitest-environment jsdom

import { installSvgCoordinates } from "../test/svgCoordinates";
import { renderWithProbe, type Probe, type RenderReport } from "@weng-lab/render-probe";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../src/browser/GenomeBrowser";
import { createBrowserStore } from "../src/browser/state/browserStore";
import { createTrackStore } from "../src/browser/state/trackStore";
import { useTooltip } from "../src/browser/tooltip/useTooltip";
import { defineTrackModule } from "../src/modules/defineTrackModule";

async function revealTrackActions(probe: Probe, title: string) {
  const opener = document.querySelector<HTMLButtonElement>(
    `button[aria-label="Actions for track ${title}"]`,
  );
  if (opener) await probe.measure(() => opener.click());
}

function TestRenderer({ color }: { color: string }) {
  return <rect fill={color} />;
}

function TestSettings() {
  return <div>Test settings</div>;
}

const module = defineTrackModule({
  type: "profile-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: TestRenderer },
  settingsComponent: TestSettings,
});

// Resolves immediately unless a test holds its requests with `holdSlowRequests`.
let slowRequests: (() => void)[] | undefined;
const slowModule = defineTrackModule({
  type: "profile-slow-test",
  configSchema: z.object({}),
  fetch: () =>
    new Promise<null>((resolve) => {
      if (slowRequests) slowRequests.push(() => resolve(null));
      else resolve(null);
    }),
  render: { full: TestRenderer },
});

function TooltipRenderer() {
  const tooltip = useTooltip<string, Record<string, never>>();
  return (
    <rect
      data-testid="tooltip-target"
      onMouseMove={(event) => tooltip.show("item", event)}
      onMouseLeave={tooltip.hide}
    />
  );
}

function TestTooltip({ item }: { item: string }) {
  return <text>{item}</text>;
}

const tooltipModule = defineTrackModule<string>()({
  type: "profile-tooltip-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: TooltipRenderer },
  tooltipComponent: TestTooltip,
});

const rulerModule = defineTrackModule({
  type: "profile-ruler",
  isRuler: true,
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: TestRenderer },
});

let probe: Probe | undefined;

afterEach(() => {
  probe?.unmount();
  probe = undefined;
  slowRequests = undefined;
});

async function mountBrowser({
  slowTrack = false,
  tooltipTrack = false,
}: { slowTrack?: boolean; tooltipTrack?: boolean } = {}) {
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 0, end: 1_000 },
    marginWidth: 100,
    trackWidth: 1_000,
    titleSize: 10,
  });
  const trackStore = createTrackStore({
    modules: [module, slowModule, tooltipModule, rulerModule],
    tracks: [
      ...(slowTrack || tooltipTrack ? ["first", "second"] : ["first", "second", "third"]).map(
        createTrack,
      ),
      ...(tooltipTrack
        ? [
            tooltipModule.create({
              base: { id: "third", title: "third", height: 20 },
              config: {},
            }),
          ]
        : []),
      ...(slowTrack
        ? [
            slowModule.create({
              base: { id: "third", title: "third", height: 20 },
              config: {},
            }),
          ]
        : []),
    ],
  });
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  return { probe, browserStore, trackStore };
}

function createTrack(id: string) {
  return module.create({ base: { id, title: id, height: 20 }, config: {} });
}

/**
 * Components to include in the report. Each row has two `PanTrack`s (title
 * and content) and the browser has two `Highlights` layers, so their counts per
 * render are 2 per row and 2 per browser.
 */
function counts(report: RenderReport, ...extra: string[]) {
  return report.pick(
    ...extra,
    "BrowserProvider",
    "BrowserCanvas",
    "TrackStack",
    "TrackRow",
    "TrackFrame",
    "PanTrack",
    "TrackControls",
    "TrackContent",
    "TestRenderer",
    "Highlights",
  );
}

describe("GenomeBrowser renders with three tracks", () => {
  // Download settings update locally; exporting must not render the track tree.
  it("downloads a track", async () => {
    const { probe } = await mountBrowser();
    const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:track-export");
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = vi.fn<(url: string) => void>();
      },
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    onTestFinished(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });
    await revealTrackActions(probe, "second");
    await probe.measure(() =>
      document
        .querySelector<SVGGElement>('[aria-label="Settings for second"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    const report = await probe.measure(async () => {
      document.querySelector<HTMLButtonElement>('[aria-label="Download track as SVG"]')!.click();
      await Promise.resolve();
    });
    expect(createObjectURL).toHaveBeenCalledOnce();
    console.log("report", counts(report));
  });

  it("keeps PNG preparation and failure updates inside the download controls", async () => {
    const { probe } = await mountBrowser();
    let image: HTMLImageElement;
    vi.stubGlobal(
      "Image",
      class {
        src = "";
        onload = null;
        onerror: (() => void) | null = null;
        constructor() {
          image = this as unknown as HTMLImageElement;
        }
      },
    );
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:pending-png");
        static revokeObjectURL = vi.fn<(url: string) => void>();
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    await revealTrackActions(probe, "second");
    await probe.measure(() =>
      document
        .querySelector<SVGGElement>('[aria-label="Settings for second"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    // The button calls the core hook. Starting conversion only shows local progress.
    const started = await probe.measure(() =>
      document.querySelector<HTMLButtonElement>('[aria-label="Download track as PNG"]')!.click(),
    );
    expect(document.querySelector("output")?.textContent).toBe("Preparing image…");
    const failed = await probe.measure(async () => {
      image.onerror?.(new Event("error"));
      await Promise.resolve();
    });
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "could not be converted",
    );
    console.log(
      "started",
      started.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    );
    console.log(
      "failed",
      failed.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    );
  });

  // A local checkbox changes export composition without mutating either store.
  it("toggles the ruler option", async () => {
    const { probe, trackStore } = await mountBrowser();
    await probe.measure(() =>
      trackStore
        .getState()
        .addTrack(
          rulerModule.create({ base: { id: "ruler", title: "Ruler", height: 22 }, config: {} }),
        ),
    );
    await revealTrackActions(probe, "second");
    await probe.measure(() =>
      document
        .querySelector<SVGGElement>('[aria-label="Settings for second"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    const checkbox = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(checkbox.checked).toBe(false);
    const report = await probe.measure(() => checkbox.click());
    expect(checkbox.checked).toBe(true);
    console.log(
      "report",
      report.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    );
  });
  it("mounts", async () => {
    const { probe } = await mountBrowser();

    console.log("probe", counts(probe.mounted));
  });

  it("commits a region change and settles the fetch", async () => {
    const { probe, browserStore } = await mountBrowser();

    const report = await probe.measure(() =>
      browserStore.getState().setRegion({ chromosome: "chr1", start: 500, end: 1_500 }),
    );

    console.log("report", counts(report));
  });

  it("drags a pan inside the pre-loaded window", async () => {
    const { probe, browserStore } = await mountBrowser();
    const svg = document.querySelector<SVGSVGElement>("#browserSVG");
    const panTarget = Array.from(svg?.querySelectorAll<SVGGElement>("g") ?? []).find(
      (group) => group.style.cursor === "grab",
    );
    if (!svg || !panTarget) throw new Error("Expected a pannable track");
    installSvgCoordinates(svg);
    installPointerCapture(panTarget);

    // A 200px drag moves the view by 200 bases, well inside the one-span margin
    // loaded on each side, so no track fetches. Drag frames move the content without
    // rendering. Necessary: the commit renders every row once for the new visible
    // region, and the view, stack, and Highlights once.
    const report = await probe.measure(() => {
      panTarget.dispatchEvent(pointerEvent("pointerdown", 500));
      panTarget.dispatchEvent(pointerEvent("pointermove", 300));
      panTarget.dispatchEvent(pointerEvent("pointerup", 300));
    });

    expect(browserStore.getState().region).toEqual({
      chromosome: "chr1",
      start: 200,
      end: 1_200,
    });
    console.log("report", counts(report));
  });

  it("cancels a pan preview when the window loses focus", async () => {
    const { probe, browserStore } = await mountBrowser();
    const svg = document.querySelector<SVGSVGElement>("#browserSVG");
    const panTarget = Array.from(svg?.querySelectorAll<SVGGElement>("g") ?? []).find(
      (group) => group.style.cursor === "grab",
    );
    if (!svg || !panTarget) throw new Error("Expected a pannable track");
    installSvgCoordinates(svg);
    installPointerCapture(panTarget);

    // Preview changes only the SVG transform. The active PanTrack renders once
    // to show the grabbing cursor and once to restore it after interruption.
    const started = await probe.measure(() =>
      panTarget.dispatchEvent(pointerEvent("pointerdown", 500)),
    );
    const moved = await probe.measure(() =>
      panTarget.dispatchEvent(pointerEvent("pointermove", 300)),
    );
    const interrupted = await probe.measure(() => window.dispatchEvent(new Event("blur")));
    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 0, end: 1_000 });
    expect(panTarget.style.cursor).toBe("grab");
    console.log("started", counts(started));
    console.log("moved", counts(moved));
    console.log("interrupted", counts(interrupted));
  });

  it("shows fast tracks before a slow track resolves", async () => {
    const { probe, browserStore } = await mountBrowser({ slowTrack: true });
    const requests: (() => void)[] = [];
    slowRequests = requests;

    // setRegion commits a region outside the loaded window. The two fast tracks
    // resolve at once and the third track's request stays pending. Necessary: every
    // row renders once for the new region, then each fast row once for its data.
    const commit = await probe.measure(() =>
      browserStore.getState().setRegion({ chromosome: "chr1", start: 3_000, end: 4_000 }),
    );
    expect(requests).toHaveLength(1);
    console.log("commit", counts(commit));

    const resolve = await probe.measure(() => requests[0]?.());
    console.log("resolve", counts(resolve));
  });

  it("changes the track width", async () => {
    const { probe, browserStore } = await mountBrowser();

    // setTrackWidth resizes the view at once; the refetch at the new width waits for
    // the width debounce to settle. Necessary: every row renders once for the new
    // width and once for its new data; the view, stack, and Highlights once.
    const report = await probe.measure(async () => {
      browserStore.getState().setTrackWidth(1_200);
      await new Promise((resolve) => {
        setTimeout(resolve, 250);
      });
    });

    console.log("report", counts(report));
  });

  it("updates one track's color", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().updateTrack("second", { base: { color: "#ff0000" } }),
    );

    console.log("report", counts(report));
  });

  it("updates one track's metadata", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().updateTrack("second", { metadata: { Interesting: true } }),
    );

    // Nothing renders: rows don't draw metadata, and the fetch key ignores it, so no row
    // fetches again.
    console.log("report", counts(report));
  });

  it("saves a metadata field typed in the settings", async () => {
    const { probe, trackStore } = await mountBrowser();
    await revealTrackActions(probe, "second");
    await probe.measure(() =>
      document
        .querySelector<SVGGElement>('[aria-label="Settings for second"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    const addField = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Add field",
    )!;
    await probe.measure(() => addField.click());
    const [name, value] = Array.from(
      document.querySelectorAll<HTMLInputElement>('[aria-label="Field 1"] input[type="text"]'),
    );
    const type = (input: HTMLInputElement, text: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await probe.measure(() => type(name, "Interesting"));

    const report = await probe.measure(() => type(value, "yes"));
    expect(trackStore.getState().getTrack("second")?.metadata).toEqual({ Interesting: "yes" });

    console.log(
      "report",
      counts(
        report,
        "SettingsModalController",
        "DefaultSettingsModal",
        "TrackMetadataControls",
        "TrackMetadataEditor",
        "TrackDownloadControls",
      ),
    );
  });

  it("adds a fourth track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().addTrack(createTrack("fourth")));

    console.log("report", counts(report));
  });

  it("adds a highlight", async () => {
    const { probe, browserStore } = await mountBrowser();

    const report = await probe.measure(() =>
      browserStore.getState().addHighlight({
        id: "highlight",
        region: { start: 600, end: 700 },
        color: "#00ff00",
      }),
    );

    console.log("report", counts(report));
  });

  // setSelectionMode changes the wheel gate and selection overlay without changing tracks.
  it("changes the selection mode", async () => {
    const { probe, browserStore } = await mountBrowser();

    const report = await probe.measure(() => browserStore.getState().setSelectionMode("highlight"));

    console.log("report", counts(report));
  });

  // Dragging the selection overlay previews locally, then commits a genomic region.
  it("previews and commits a region selection", async () => {
    const { probe, browserStore } = await mountBrowser();
    await probe.measure(() => browserStore.getState().setSelectionMode("zoom"));
    const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
    installSvgCoordinates(svg);
    const hitArea = svg.querySelector("[data-selection-overlay]")!;

    const started = await probe.measure(() =>
      hitArea.dispatchEvent(pointerEvent("pointerdown", 300)),
    );
    const moved = await probe.measure(() =>
      document.dispatchEvent(pointerEvent("pointermove", 700)),
    );
    const committed = await probe.measure(() =>
      document.dispatchEvent(pointerEvent("pointerup", 700)),
    );

    expect(browserStore.getState().region).toEqual({ chromosome: "chr1", start: 200, end: 600 });
    console.log("started", counts(started, "RegionSelection"));
    console.log("moved", counts(moved, "RegionSelection"));
    console.log("committed", counts(committed, "RegionSelection"));
  });

  // A changed highlight style makes an active highlight drag obsolete, so it is discarded.
  it("discards a region selection when its context changes", async () => {
    const { probe, browserStore } = await mountBrowser();
    await probe.measure(() => browserStore.getState().setSelectionMode("highlight"));
    const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
    installSvgCoordinates(svg);
    const hitArea = svg.querySelector("[data-selection-overlay]")!;
    await probe.measure(() => {
      hitArea.dispatchEvent(pointerEvent("pointerdown", 300));
      document.dispatchEvent(pointerEvent("pointermove", 700));
    });

    const discarded = await probe.measure(() =>
      browserStore.getState().setSelectionHighlight({ color: "red", opacity: 0.5, type: "filled" }),
    );

    expect(svg.querySelector("[data-region-selection]")).toBeNull();
    console.log("discarded", counts(discarded, "RegionSelection"));
  });

  it("removes a track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().removeTrack("second"));

    console.log("report", counts(report));
  });

  // A right click on a track calls the context menu store's `openContextMenu`.
  it("opens and closes the context menu", async () => {
    const { probe } = await mountBrowser();
    const target = Array.from(document.querySelectorAll("#browserSVG text")).find(
      (text) => text.textContent === "second (full)",
    );
    if (!target) throw new Error("Expected a track title");

    const opened = await probe.measure(() =>
      target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
    );
    expect(document.body.textContent).toContain("remove");
    const closed = await probe.measure(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    );
    expect(document.body.textContent).not.toContain("remove");

    console.log("opened", counts(opened, "ContextMenuController"));
    console.log("closed", counts(closed, "ContextMenuController"));
  });

  // The settings button calls the settings store's `openSettings`.
  it("opens track settings", async () => {
    const { probe } = await mountBrowser();
    await revealTrackActions(probe, "second");
    const button = document.querySelector('[aria-label="Settings for second"]');
    if (!button) throw new Error("Expected a settings button");

    const report = await probe.measure(() =>
      button.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(document.body.textContent).toContain("Test settings");

    console.log("report", counts(report, "SettingsModalController", "TestSettings"));
  });

  // Change pins through the public store while the settings dialog is open.
  it("updates pin state in an open settings header", async () => {
    const { probe, trackStore } = await mountBrowser();
    await revealTrackActions(probe, "second");
    const button = document.querySelector('[aria-label="Settings for second"]');
    if (!button) throw new Error("Expected a settings button");
    await probe.measure(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    const report = await probe.measure(() => trackStore.getState().setPinnedTrackIds(["second"]));
    console.log(
      "report",
      report.pick("SettingsModalHeader", "DefaultSettingsModal", "TestSettings"),
    );
  });

  // `useTooltip().show` and `hide` from a renderer's pointer events, which update the
  // browser's tooltip store after an animation frame.
  it("shows and hides a tooltip", async () => {
    const { probe } = await mountBrowser({ tooltipTrack: true });
    const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
    installSvgCoordinates(svg);
    Object.defineProperty(SVGElement.prototype, "getBBox", {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 120, height: 30 }),
    });
    onTestFinished(() => {
      Reflect.deleteProperty(SVGElement.prototype, "getBBox");
    });
    const target = document.querySelector('[data-testid="tooltip-target"]')!;

    const shown = await probe.measure(async () => {
      target.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 200 }));
      await new Promise(requestAnimationFrame);
    });
    const hidden = await probe.measure(() =>
      target.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })),
    );

    const names = ["BrowserCanvas", "TrackStack", "TrackRow", "TooltipRenderer", "TooltipOverlay"];
    console.log("shown", shown.pick(...names, "TestTooltip"));
    console.log("hidden", hidden.pick(...names));
  });

  it("pins a track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().setPinnedTrackIds(["third"]));

    console.log("report", counts(report));
  });

  // Dragging only updates the overlay; cancellation leaves the committed rows untouched.
  it("measures reorder preview and cancellation", async () => {
    const { probe, trackStore } = await mountBrowser();
    const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
    installSvgCoordinates(svg);
    const handle = svg.querySelector('rect[style*="cursor: grab"]')!;
    const event = (type: string, clientY: number) => {
      const pointer = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
      Object.assign(pointer, { pointerId: 1, isPrimary: true });
      return pointer;
    };
    const started = await probe.measure(() => handle.dispatchEvent(event("pointerdown", 10)));
    const moved = await probe.measure(() => document.dispatchEvent(event("pointermove", 60)));
    const cancelled = await probe.measure(() => document.dispatchEvent(event("pointercancel", 60)));
    expect(trackStore.getState().order).toEqual(["first", "second", "third"]);
    expect(document.querySelector("[data-track-drag-overlay]")).toBeNull();
    const counts = (report: RenderReport) =>
      report.pick(
        "TrackDragProvider",
        "TrackDragHandle",
        "TrackStack",
        "TrackRow",
        "TrackFrame",
        "TrackContent",
        "TestRenderer",
      );
    // The shared owner paints an overlay without moving or cloning scientific content.
    // Cancellation removes that overlay without rendering the committed rows.
    console.log("started", counts(started));
    console.log("moved", counts(moved));
    console.log("cancelled", counts(cancelled));
  });

  it("reorders tracks", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().reorderTracks(["third", "first", "second"]),
    );

    console.log("report", counts(report));
  });
});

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
  const event = new MouseEvent(type, {
    bubbles: true,
    button: 0,
    clientX,
    clientY: 0,
  });
  Object.defineProperties(event, {
    isPrimary: { value: true },
    pointerId: { value: 1 },
  });
  return event;
}
