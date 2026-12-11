// @vitest-environment jsdom

import { renderWithProbe } from "@weng-lab/render-probe";
import type { Probe, RenderReport } from "@weng-lab/render-probe";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { GenomeBrowser } from "../../src/browser/GenomeBrowser";
import { createBrowserStore } from "../../src/browser/state/browserStore";
import { createTrackStore } from "../../src/browser/state/trackStore";
import { useTooltip } from "../../src/browser/tooltip/useTooltip";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

// Render budgets: exact committed render counts for common interactions. A higher
// number fails the test. Accept a lower one with `vitest -u` after confirming it.
// See .agents/skills/verify-renders/SKILL.md.

async function revealTrackActions(probe: Probe, title: string) {
  const opener = document.querySelector<HTMLButtonElement>(
    `button[aria-label="Actions for track ${title}"]`,
  );
  if (opener) {
    await probe.measure(() => opener.click());
  }
}

function TestRenderer({ color }: { color: string }) {
  return <rect fill={color} />;
}

function TestSettings() {
  return <div>Test settings</div>;
}

const module = defineTrackModule({
  type: "render-budget-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: TestRenderer },
  settingsComponent: TestSettings,
});

// Resolves immediately unless a test holds its requests with `holdSlowRequests`.
let slowRequests: (() => void)[] | undefined;
const slowModule = defineTrackModule({
  type: "render-budget-slow-test",
  configSchema: z.object({}),
  fetch: () =>
    new Promise<null>((resolve) => {
      if (slowRequests) {
        slowRequests.push(() => resolve(null));
      } else {
        resolve(null);
      }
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
  type: "render-budget-tooltip-test",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: TooltipRenderer },
  tooltipComponent: TestTooltip,
});

const rulerModule = defineTrackModule({
  type: "budget-ruler",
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
 * The components whose counts the budgets track. Each row has two `PanTrack`s (title
 * and content) and the browser has two `Highlights` layers, so their counts per
 * render are 2 per row and 2 per browser.
 */
function budget(report: RenderReport, ...extra: string[]) {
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

describe("GenomeBrowser render budgets with three tracks", () => {
  // Download settings update locally; exporting must not render the track tree.
  it("downloads a track without rendering the browser or track tree", async () => {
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
    // Necessary: only local progress updates. No browser or track component renders.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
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
    // Necessary: one local render to show progress and one to show the error.
    // The settings shell and track tree show no changed values and do not render.
    expect(
      started.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    ).toMatchInlineSnapshot(`
        {
          "SettingsModalController": 0,
          "TestRenderer": 0,
          "TrackDownloadControls": 1,
          "TrackRow": 0,
        }
      `);
    expect(
      failed.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    ).toMatchInlineSnapshot(`
        {
          "SettingsModalController": 0,
          "TestRenderer": 0,
          "TrackDownloadControls": 1,
          "TrackRow": 0,
        }
      `);
  });

  // A local checkbox changes export composition without mutating either store.
  it("toggles the ruler option without rendering the track tree", async () => {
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
    // Necessary: only the controls render to show the changed checkbox.
    expect(
      report.pick("TrackDownloadControls", "SettingsModalController", "TrackRow", "TestRenderer"),
    ).toMatchInlineSnapshot(`
        {
          "SettingsModalController": 0,
          "TestRenderer": 0,
          "TrackDownloadControls": 1,
          "TrackRow": 0,
        }
      `);
  });
  it("mounts", async () => {
    const { probe } = await mountBrowser();

    // Necessary: one render for the provider, and two for the canvas and stack, 3
    // per row component, 6 PanTracks, and 2 Highlights, then 1 per row when its data
    // arrives. Mounting still takes a second canvas commit for the SVG element.
    expect(budget(probe.mounted)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 2,
        "BrowserProvider": 1,
        "Highlights": 4,
        "PanTrack": 18,
        "TestRenderer": 3,
        "TrackContent": 6,
        "TrackControls": 9,
        "TrackFrame": 9,
        "TrackRow": 9,
        "TrackStack": 2,
      }
    `);
  });

  it("commits a region change and settles the fetch", async () => {
    const { probe, browserStore } = await mountBrowser();

    const report = await probe.measure(() =>
      browserStore.getState().setRegion({ chromosome: "chr1", start: 500, end: 1_500 }),
    );

    // Necessary: every row renders once for the new region; the pan keeps each track's
    // old data on screen and its new data arrives in the same commit. The view, stack,
    // and both Highlights layers reposition once. The canvas reads the region.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 6,
        "TestRenderer": 3,
        "TrackContent": 3,
        "TrackControls": 0,
        "TrackFrame": 3,
        "TrackRow": 3,
        "TrackStack": 1,
      }
    `);
  });

  it("drags a pan inside the pre-loaded window", async () => {
    const { probe, browserStore } = await mountBrowser();
    const svg = document.querySelector<SVGSVGElement>("#browserSVG");
    const panTarget = Array.from(svg?.querySelectorAll<SVGGElement>("g") ?? []).find(
      (group) => group.style.cursor === "grab",
    );
    if (!svg || !panTarget) {
      throw new Error("Expected a pannable track");
    }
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
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 6,
        "TestRenderer": 3,
        "TrackContent": 3,
        "TrackControls": 0,
        "TrackFrame": 3,
        "TrackRow": 3,
        "TrackStack": 1,
      }
    `);
  });

  it("cancels a pan preview when the window loses focus", async () => {
    const { probe, browserStore } = await mountBrowser();
    const svg = document.querySelector<SVGSVGElement>("#browserSVG");
    const panTarget = Array.from(svg?.querySelectorAll<SVGGElement>("g") ?? []).find(
      (group) => group.style.cursor === "grab",
    );
    if (!svg || !panTarget) {
      throw new Error("Expected a pannable track");
    }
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
    expect(budget(started)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 1,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(budget(moved)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(budget(interrupted)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 1,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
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
    expect(budget(commit)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 10,
        "TestRenderer": 5,
        "TrackContent": 5,
        "TrackControls": 3,
        "TrackFrame": 5,
        "TrackRow": 5,
        "TrackStack": 1,
      }
    `);

    // Necessary: only the slow row renders for its data. Nothing else changes.
    const resolve = await probe.measure(() => requests[0]?.());
    expect(budget(resolve)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 6,
        "TestRenderer": 1,
        "TrackContent": 1,
        "TrackControls": 3,
        "TrackFrame": 3,
        "TrackRow": 1,
        "TrackStack": 0,
      }
    `);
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

    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 1,
        "Highlights": 2,
        "PanTrack": 18,
        "TestRenderer": 6,
        "TrackContent": 6,
        "TrackControls": 6,
        "TrackFrame": 9,
        "TrackRow": 6,
        "TrackStack": 1,
      }
    `);
  });

  it("updates one track's color", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().updateTrack("second", { base: { color: "#ff0000" } }),
    );

    // Necessary: only the updated row renders, once per component. Nothing is wasted.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 2,
        "TestRenderer": 1,
        "TrackContent": 1,
        "TrackControls": 1,
        "TrackFrame": 1,
        "TrackRow": 1,
        "TrackStack": 0,
      }
    `);
  });

  it("updates one track's metadata without rendering the track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().updateTrack("second", { metadata: { Interesting: true } }),
    );

    // Nothing renders: rows don't draw metadata, and the fetch key ignores it, so no row
    // fetches again.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  it("saves a metadata field typed in the settings without rendering the track", async () => {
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
      document.querySelectorAll<HTMLInputElement>(
        '[aria-label="Field 1"] input:not(.MuiSelect-nativeInput)',
      ),
    );
    const type = (input: HTMLInputElement, text: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
    await probe.measure(() => type(name, "Interesting"));

    const report = await probe.measure(() => type(value, "yes"));
    expect(trackStore.getState().getTrack("second")?.metadata).toEqual({ Interesting: "yes" });

    // Necessary: the metadata section renders once for the typed value and the save it
    // makes. The rest of the modal and the track tree don't read metadata.
    expect(
      budget(
        report,
        "SettingsModalController",
        "DefaultSettingsModal",
        "TrackMetadataControls",
        "TrackMetadataEditor",
        "TrackDownloadControls",
      ),
    ).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "DefaultSettingsModal": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "SettingsModalController": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackDownloadControls": 0,
        "TrackFrame": 0,
        "TrackMetadataControls": 1,
        "TrackMetadataEditor": 1,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  it("adds a fourth track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().addTrack(createTrack("fourth")));

    // Necessary: the new row mounts once per component and renders again for its data,
    // and the view, stack, and Highlights render once for the taller browser. The three
    // existing rows do not move but still render once: createTrackStackLayouts returns new
    // layout objects. The loading gate re-renders every TrackDragHandle's frame twice.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 18,
        "TestRenderer": 1,
        "TrackContent": 2,
        "TrackControls": 8,
        "TrackFrame": 9,
        "TrackRow": 5,
        "TrackStack": 1,
      }
    `);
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

    // Necessary: only the two Highlights layers. Nothing is wasted.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  // setSelectionMode changes the wheel gate and selection overlay without changing tracks.
  it("changes the selection mode without rendering the track tree", async () => {
    const { probe, browserStore } = await mountBrowser();

    const report = await probe.measure(() => browserStore.getState().setSelectionMode("highlight"));

    // Necessary: only the gate subscribers update. None of the budgeted track tree renders.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  // Dragging the selection overlay previews locally, then commits a genomic region.
  it("previews and commits a region selection without rendering tracks during the preview", async () => {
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
    // Necessary: gesture start and preview update only RegionSelection. The commit
    // moves the viewport, then the loading gate and data refresh update the tracks.
    expect(budget(started, "RegionSelection")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "RegionSelection": 1,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(budget(moved, "RegionSelection")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "RegionSelection": 1,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(budget(committed, "RegionSelection")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 12,
        "RegionSelection": 2,
        "TestRenderer": 3,
        "TrackContent": 6,
        "TrackControls": 6,
        "TrackFrame": 6,
        "TrackRow": 6,
        "TrackStack": 1,
      }
    `);
  });

  it("removes a track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().removeTrack("second"));

    // Necessary: the view and stack render once for the shorter browser, and the third
    // row moves up. The first row does not move but still renders once:
    // createTrackStackLayouts returns new layout objects.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 4,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 2,
        "TrackFrame": 2,
        "TrackRow": 2,
        "TrackStack": 1,
      }
    `);
  });

  // A right click on a track calls the context menu store's `openContextMenu`.
  it("opens and closes the context menu", async () => {
    const { probe } = await mountBrowser();
    const target = Array.from(document.querySelectorAll("#browserSVG text")).find(
      (text) => text.textContent === "second (full)",
    );
    if (!target) {
      throw new Error("Expected a track title");
    }

    const opened = await probe.measure(() =>
      target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
    );
    expect(document.body.textContent).toContain("remove");
    const closed = await probe.measure(() =>
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    );
    expect(document.body.textContent).not.toContain("remove");

    // Necessary: only the menu renders to open and close. No browser or track component
    // renders.
    expect(budget(opened, "ContextMenuController")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "ContextMenuController": 1,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(budget(closed, "ContextMenuController")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "ContextMenuController": 1,
        "Highlights": 0,
        "PanTrack": 0,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 0,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  // The settings button calls the settings store's `openSettings`.
  it("opens track settings", async () => {
    const { probe } = await mountBrowser();
    await revealTrackActions(probe, "second");
    const button = document.querySelector('[aria-label="Settings for second"]');
    if (!button) {
      throw new Error("Expected a settings button");
    }

    const report = await probe.measure(() =>
      button.dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(document.body.textContent).toContain("Test settings");

    // Necessary: close the compact controls and open settings; track data does not render.
    expect(budget(report, "SettingsModalController", "TestSettings")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "BrowserProvider": 0,
        "Highlights": 0,
        "PanTrack": 0,
        "SettingsModalController": 1,
        "TestRenderer": 0,
        "TestSettings": 1,
        "TrackContent": 0,
        "TrackControls": 1,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  // Change pins through the public store while the settings dialog is open.
  it("updates pin state in an open settings header", async () => {
    const { probe, trackStore } = await mountBrowser();
    await revealTrackActions(probe, "second");
    const button = document.querySelector('[aria-label="Settings for second"]');
    if (!button) {
      throw new Error("Expected a settings button");
    }
    await probe.measure(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));

    const report = await probe.measure(() => trackStore.getState().setPinnedTrackIds(["second"]));
    // Necessary: the header shows the new pin state. The modal and settings content
    // also render through the existing BrowserView parent update on reorder; those
    // renders are wasteful but unchanged by the pin button.
    expect(report.pick("SettingsModalHeader", "DefaultSettingsModal", "TestSettings"))
      .toMatchInlineSnapshot(`
        {
          "DefaultSettingsModal": 1,
          "SettingsModalHeader": 1,
          "TestSettings": 1,
        }
      `);
  });

  // `useTooltip().show` and `hide` from a renderer's pointer events, which update the
  // browser's tooltip store after an animation frame.
  it("shows and hides a tooltip", async () => {
    const { probe } = await mountBrowser({ tooltipTrack: true });
    const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
    const point = { x: 0, y: 0, matrixTransform: () => ({ x: point.x, y: point.y }) };
    const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: () => matrix };
    Object.assign(svg, { createSVGPoint: () => point, getScreenCTM: () => matrix });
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

    // Necessary: the overlay renders the content, then again once it is measured.
    // Hiding renders only the overlay. No browser or track component renders.
    const names = ["BrowserCanvas", "TrackStack", "TrackRow", "TooltipRenderer", "TooltipOverlay"];
    expect(shown.pick(...names, "TestTooltip")).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "TestTooltip": 1,
        "TooltipOverlay": 2,
        "TooltipRenderer": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(hidden.pick(...names)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 0,
        "TooltipOverlay": 1,
        "TooltipRenderer": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  it("pins a track", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() => trackStore.getState().setPinnedTrackIds(["third"]));

    // Necessary: the rows that move render once, and the pinned row's controls show its
    // new pin state. The view and stack render once for the new layout.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 6,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 3,
        "TrackFrame": 3,
        "TrackRow": 3,
        "TrackStack": 1,
      }
    `);
  });

  // Dragging only updates the overlay; cancellation leaves the committed rows untouched.
  it("budgets reorder preview and cancellation", async () => {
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
    expect(counts(started)).toMatchInlineSnapshot(`
      {
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackDragHandle": 0,
        "TrackDragProvider": 1,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(counts(moved)).toMatchInlineSnapshot(`
      {
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackDragHandle": 0,
        "TrackDragProvider": 1,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
    expect(counts(cancelled)).toMatchInlineSnapshot(`
      {
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackDragHandle": 0,
        "TrackDragProvider": 1,
        "TrackFrame": 0,
        "TrackRow": 0,
        "TrackStack": 0,
      }
    `);
  });

  it("reorders tracks", async () => {
    const { probe, trackStore } = await mountBrowser();

    const report = await probe.measure(() =>
      trackStore.getState().reorderTracks(["third", "first", "second"]),
    );

    // Necessary: every row moves, so each renders once. The view and stack render once
    // for the new layout. Neither renderer data nor highlights change.
    expect(budget(report)).toMatchInlineSnapshot(`
      {
        "BrowserCanvas": 1,
        "BrowserProvider": 0,
        "Highlights": 2,
        "PanTrack": 6,
        "TestRenderer": 0,
        "TrackContent": 0,
        "TrackControls": 3,
        "TrackFrame": 3,
        "TrackRow": 3,
        "TrackStack": 1,
      }
    `);
  });
});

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
