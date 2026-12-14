// @vitest-environment jsdom

import {
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
  GenomeBrowser,
  hg38,
  type AnyTrackModule,
  type TrackStoreInstance,
} from "@weng-lab/genomebrowser";
import {
  TrackBaseSettings,
  TrackRowHeightSettings,
  TrackRowLayoutSettings,
  type RowLayoutConfig,
  type TrackRowLayoutSettingsProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type MultiModeConfig = RowLayoutConfig & { mode: "rows" | "density" };

const configSchema = z.object({
  rowHeight: z.number().finite().min(1).default(12),
  mode: z.enum(["rows", "density"]).default("rows"),
});

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
});

describe("TrackRowHeightSettings", () => {
  it("updates only config.rowHeight without dividing or mutating non-row base.height", async () => {
    vi.useFakeTimers();
    const module = defineTrackModule({
      type: "multi-mode-row-height",
      configSchema,
      fetch: async () => null,
      render: { full: () => null },
      settingsComponent: (props) => (
        <TrackBaseSettings {...props}>
          <TrackRowHeightSettings {...props} />
        </TrackBaseSettings>
      ),
    });

    const trackStore = createTrackStore({
      modules: [module],
      tracks: [
        module.create({
          base: { id: "status-bar", title: "Status bar", height: 914 },
          config: { rowHeight: 18, mode: "rows" },
        }),
        module.create({
          base: { id: "density", title: "Density", height: 36 },
          config: { rowHeight: 12, mode: "density" },
        }),
      ],
    });

    await mountSettings(trackStore, "status-bar");

    expect(getOptionalInput("Height")).toBeUndefined();
    const rowHeight = getInput("Row height");
    expect(rowHeight.value).toBe("18");

    updateInput(rowHeight, "20");
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(trackStore.getState().getTrack("status-bar")).toMatchObject({
      base: { height: 914 },
      config: { rowHeight: 20 },
    });
    expect(trackStore.getState().getTrack("density")).toMatchObject({
      base: { height: 36 },
      config: { rowHeight: 12 },
    });

    clickButton("Apply Row height to all tracks of this type");

    expect(trackStore.getState().getTrack("status-bar")).toMatchObject({
      base: { height: 914 },
      config: { rowHeight: 20 },
    });
    expect(trackStore.getState().getTrack("density")).toMatchObject({
      base: { height: 36 },
      config: { rowHeight: 20 },
    });

    updateInput(rowHeight, "0");
    expect(getButton("Apply Row height to all tracks of this type").disabled).toBe(true);
    expect(container?.textContent).toContain("Enter a row height of at least 1.");
  });
});

describe("TrackRowLayoutSettings safety modes", () => {
  it("hides Height and updates only rowHeight when heightMode is row-height-only", async () => {
    vi.useFakeTimers();
    const module = makeModule((props) => (
      <TrackRowLayoutSettings {...props} heightMode="row-height-only" />
    ));
    const trackStore = createTrackStore({
      modules: [module],
      tracks: [
        module.create({
          base: { id: "squish", title: "Squish track", height: 30 },
          config: { rowHeight: 12, mode: "rows" },
        }),
      ],
    });

    await mountSettings(trackStore, "squish");

    expect(getOptionalInput("Height")).toBeUndefined();
    updateInput(getInput("Row height"), "16");
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(trackStore.getState().getTrack("squish")).toMatchObject({
      base: { height: 30 },
      config: { rowHeight: 16 },
    });
  });

  it("hides Height for tracks where getRowCount returns null and preserves non-row siblings on Apply to all", async () => {
    vi.useFakeTimers();
    const module = makeModule((props) => (
      <TrackRowLayoutSettings
        {...props}
        getRowCount={(candidate) => (candidate.config.mode === "density" ? null : 2)}
      />
    ));
    const trackStore = createTrackStore({
      modules: [module],
      tracks: [
        module.create({
          base: { id: "density", title: "Density track", height: 36 },
          config: { rowHeight: 14, mode: "density" },
        }),
        module.create({
          base: { id: "rows", title: "Row track", height: 38 },
          config: { rowHeight: 12, mode: "rows" },
        }),
      ],
    });

    await mountSettings(trackStore, "density");

    expect(getOptionalInput("Height")).toBeUndefined();
    updateInput(getInput("Row height"), "15");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(trackStore.getState().getTrack("density")).toMatchObject({
      base: { height: 36 },
      config: { rowHeight: 15 },
    });

    clickButton("Apply Row height to all tracks of this type");
    expect(trackStore.getState().getTrack("density")).toMatchObject({
      base: { height: 36 },
      config: { rowHeight: 15 },
    });
    expect(trackStore.getState().getTrack("rows")).toMatchObject({
      base: { height: 30 },
      config: { rowHeight: 15 },
    });
  });

  it("uses explicit getRowCount instead of base.height / rowHeight and skips non-row siblings on Apply Height to all", async () => {
    vi.useFakeTimers();
    const module = makeModule((props) => (
      <TrackRowLayoutSettings
        {...props}
        getRowCount={(candidate) => (candidate.config.mode === "density" ? null : 2)}
      />
    ));
    const trackStore = createTrackStore({
      modules: [module],
      tracks: [
        module.create({
          base: { id: "rows", title: "Row track", height: 38 },
          config: { rowHeight: 12, mode: "rows" },
        }),
        module.create({
          base: { id: "density", title: "Density track", height: 36 },
          config: { rowHeight: 14, mode: "density" },
        }),
      ],
    });

    await mountSettings(trackStore, "rows");

    updateInput(getInput("Height"), "40");
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(trackStore.getState().getTrack("rows")).toMatchObject({
      base: { height: 40 },
      config: { rowHeight: 20 },
    });

    clickButton("Apply Height to all tracks of this type");
    expect(trackStore.getState().getTrack("rows")).toMatchObject({
      base: { height: 40 },
      config: { rowHeight: 20 },
    });
    // Density track must keep its own height and rowHeight intact.
    expect(trackStore.getState().getTrack("density")).toMatchObject({
      base: { height: 36 },
      config: { rowHeight: 14 },
    });
  });
});

function makeModule(
  renderRowSettings: (
    props: TrackRowLayoutSettingsProps<MultiModeConfig, unknown>,
  ) => React.ReactNode,
) {
  return defineTrackModule({
    type: "explicit-row-layout",
    configSchema,
    fetch: async () => null,
    render: { full: () => null },
    settingsComponent: (props) => (
      <TrackBaseSettings {...props}>{renderRowSettings(props)}</TrackBaseSettings>
    ),
  }) as unknown as AnyTrackModule;
}

async function mountSettings(trackStore: TrackStoreInstance, trackId: string) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <GenomeBrowser
        sizing="fixed"
        browserStore={createBrowserStore({
          assembly: hg38,
          region: { chromosome: "chr1", start: 0, end: 10 },
        })}
        trackStore={trackStore}
      />,
    );
    await Promise.resolve();
    await Promise.resolve();
  });
  const title = trackStore.getState().getTrack(trackId)!.base.title;
  const opener = container.querySelector(`button[aria-label="Actions for track ${title}"]`);
  if (opener) {
    await act(async () => opener.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  }
  const button = document.querySelector(`button[aria-label="Settings for ${title}"]`);
  if (!button) throw new Error(`Missing settings for ${title}`);
  await act(async () => button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function getOptionalInput(label: string) {
  return Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
}

function getInput(label: string) {
  const input = getOptionalInput(label);
  if (!input) throw new Error(`Could not find input labeled ${label}`);
  return input;
}

function getButton(label: string) {
  const button = Array.from(container?.querySelectorAll<HTMLButtonElement>("button") ?? []).find(
    (candidate) => candidate.getAttribute("aria-label") === label,
  );
  if (!button) throw new Error(`Could not find button labeled ${label}`);
  return button;
}

function clickButton(label: string) {
  act(() => getButton(label).click());
}

function updateInput(input: HTMLInputElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!valueSetter) throw new Error("Input value setter is unavailable");
  act(() => {
    valueSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
