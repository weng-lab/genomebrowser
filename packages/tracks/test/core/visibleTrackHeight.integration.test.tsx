// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import type { GenomicRegion } from "@weng-lab/genomebrowser";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import type { BigBedRow } from "@weng-lab/genomebrowser-tracks/bigbed";
import { rulerModule } from "@weng-lab/genomebrowser-tracks/ruler";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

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

describe("visible row-derived track height", () => {
  it("keeps the ruler compact until visible reference sequence is available", async () => {
    const module = {
      ...rulerModule,
      fetch: vi.fn(async () => ({
        records: [{ chromosome: "chr1", start: 0, end: 1000, sequence: "a".repeat(1000) }],
      })),
    };
    const trackStore = createTrackStore({
      modules: [module],
      tracks: [
        rulerModule.create({
          base: {
            id: "ruler",
            title: "Reference",
          },
          config: { sequenceUrl: "https://example.test/ref.2bit" },
        }),
      ],
    });
    const browserStore = createBrowserStore({
      assembly: { id: "test", chromosomes: { chr1: 1000 } },
      region: { chromosome: "chr1", start: 100, end: 201 },
      trackWidth: 1000,
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await settle(() =>
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      ),
    );
    expect(trackStore.getState().getTrack("ruler")?.base.height).toBe(22);
    expect(container.textContent).not.toContain("Zoom in");
    await panTo(browserStore, { chromosome: "chr1", start: 100, end: 200 });
    expect(trackStore.getState().getTrack("ruler")?.base.height).toBe(48);
    expect(container.querySelector('[aria-label="chr1:100 A"]')).not.toBeNull();
    const fetchCount = module.fetch.mock.calls.length;
    await settle(() =>
      trackStore.getState().updateTrack("ruler", { config: { distinguishMaskedBases: true } }),
    );
    expect(container.querySelector('[aria-label="chr1:100 a"]')).not.toBeNull();
    expect(module.fetch).toHaveBeenCalledTimes(fetchCount);
    await settle(() =>
      trackStore.getState().updateTrack("ruler", { config: { distinguishMaskedBases: false } }),
    );
    expect(container.querySelector('[aria-label="chr1:100 A"]')).not.toBeNull();
    expect(module.fetch).toHaveBeenCalledTimes(fetchCount);
    await panTo(browserStore, { chromosome: "chr1", start: 100, end: 201 });
    expect(trackStore.getState().getTrack("ruler")?.base.height).toBe(22);
  });

  it("ignores denser overscan rows, then grows and shrinks after panning in both directions", async () => {
    const allRows = [
      row("left-1", 290, 310),
      row("left-2", 290, 310),
      row("left-3", 290, 310),
      row("middle", 345, 355),
      row("right-1", 390, 410),
      row("right-2", 390, 410),
      row("right-3", 390, 410),
      row("right-4", 390, 410),
    ];
    const fetch = vi.fn(async ({ demand: { region } }) =>
      allRows.filter((feature) => intersects(feature, region)),
    );
    const module = { ...bigBedModule, fetch };
    const track = bigBedModule.create({
      base: {
        id: "peaks",
        title: "Peaks",
        display: "squish",
      },
      config: { url: "YOUR_URL_HERE", rowHeight: 12 },
    });
    const trackStore = createTrackStore({ modules: [module], tracks: [track] });
    const browserStore = createBrowserStore({
      assembly: { id: "test", chromosomes: { chr1: 1_000 } },
      region: { chromosome: "chr1", start: 325, end: 375 },
      trackWidth: 100,
    });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await settle(() =>
      root?.render(
        <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
      ),
    );

    expect(fetch).toHaveBeenLastCalledWith(
      expect.objectContaining({
        demand: expect.objectContaining({
          region: { chromosome: "chr1", start: 275, end: 425 },
        }),
      }),
    );
    expect(trackStore.getState().getTrack("peaks")?.base.height).toBe(12);

    await panTo(browserStore, { chromosome: "chr1", start: 275, end: 325 });
    expect(trackStore.getState().getTrack("peaks")?.base.height).toBe(36);

    await panTo(browserStore, { chromosome: "chr1", start: 325, end: 375 });
    expect(trackStore.getState().getTrack("peaks")?.base.height).toBe(12);

    await panTo(browserStore, { chromosome: "chr1", start: 375, end: 425 });
    expect(trackStore.getState().getTrack("peaks")?.base.height).toBe(48);

    await panTo(browserStore, { chromosome: "chr1", start: 325, end: 375 });
    expect(trackStore.getState().getTrack("peaks")?.base.height).toBe(12);
  });
});

function row(name: string, start: number, end: number): BigBedRow {
  return { chromosome: "chr1", start, end, name, fields: [] };
}

function intersects(feature: BigBedRow, region: GenomicRegion) {
  return (
    feature.chromosome === region.chromosome &&
    feature.end > region.start &&
    feature.start < region.end
  );
}

async function panTo(browserStore: ReturnType<typeof createBrowserStore>, region: GenomicRegion) {
  await settle(() => browserStore.getState().setRegion(region));
}

async function settle(update: () => void) {
  await act(async () => {
    update();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}
