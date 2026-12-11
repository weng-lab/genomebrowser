// @vitest-environment jsdom

import { createTrackStore } from "@weng-lab/genomebrowser";
import type {
  TrackInstance,
  TrackMutationResult,
  TrackSource,
  TrackStoreInstance,
  TrackUpdate,
} from "@weng-lab/genomebrowser";
import { methylCModule } from "@weng-lab/genomebrowser-tracks/methylc";
import type { MethylCConfig, MethylCTooltipItem } from "@weng-lab/genomebrowser-tracks/methylc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MethylCSettings } from "../../src/methylc/settings";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const config: MethylCConfig = {
  urls: {
    plusStrand: {
      cpg: { url: "PLUS_CPG_URL" },
      chg: { url: "PLUS_CHG_URL" },
      chh: { url: "PLUS_CHH_URL" },
      depth: { url: "PLUS_DEPTH_URL" },
    },
    minusStrand: {
      cpg: { url: "MINUS_CPG_URL" },
      chg: { url: "MINUS_CHG_URL" },
      chh: { url: "MINUS_CHH_URL" },
      depth: { url: "MINUS_DEPTH_URL" },
    },
  },
  colors: {
    cpg: "#648bd8",
    chg: "#ff944d",
    chh: "#ff00ff",
    depth: "#525252",
  },
  maskCpgByCoverage: true,
  range: { min: -2, max: 8 },
};

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = undefined;
  root = undefined;
  vi.useRealTimers();
});

describe("methylC settings", () => {
  it("renders accessible controls for every methylC config option", () => {
    renderSettings();

    expect(container?.textContent).toContain("Plus-strand sources");
    expect(container?.textContent).toContain("Minus-strand sources");
    expect(container?.textContent).toContain("Colors");
    expect(container?.textContent).toContain("Rendering and range");
    expect(getInput("Plus-strand CpG URL").value).toBe(config.urls.plusStrand.cpg.url);
    expect(getInput("Plus-strand CHG URL").value).toBe(config.urls.plusStrand.chg.url);
    expect(getInput("Plus-strand CHH URL").value).toBe(config.urls.plusStrand.chh.url);
    expect(getInput("Plus-strand Depth URL").value).toBe(config.urls.plusStrand.depth.url);
    expect(getInput("Minus-strand CpG URL").value).toBe(config.urls.minusStrand.cpg.url);
    expect(getInput("Minus-strand CHG URL").value).toBe(config.urls.minusStrand.chg.url);
    expect(getInput("Minus-strand CHH URL").value).toBe(config.urls.minusStrand.chh.url);
    expect(getInput("Minus-strand Depth URL").value).toBe(config.urls.minusStrand.depth.url);
    expect(getInput("CpG color").value).toBe("#648BD8");
    expect(getInput("CHG color").value).toBe("#FF944D");
    expect(getInput("CHH color").value).toBe("#FF00FF");
    expect(getInput("Depth color").value).toBe("#525252");
    expect(getInput("Mask CpG by coverage").checked).toBe(true);
    expect(getInput("Minimum").value).toBe(String(config.range?.min));
    expect(getInput("Maximum").value).toBe(String(config.range?.max));
  });

  it("flows peer fields while keeping the range and coverage controls distinct", () => {
    renderSettings();

    expect(getFieldContainer("Plus-strand CpG URL").parentElement).toBe(
      getFieldContainer("Plus-strand CHG URL").parentElement,
    );
    expect(
      getComputedStyle(getFieldContainer("Plus-strand CpG URL").parentElement as HTMLElement)
        .display,
    ).toBe("grid");
    expect(getFieldContainer("CpG color").parentElement).toBe(
      getFieldContainer("Depth color").parentElement,
    );
    expect(getFieldContainer("Minimum").parentElement).toBe(
      getFieldContainer("Maximum").parentElement,
    );
    expect(
      getComputedStyle(getFieldContainer("Minimum").parentElement as HTMLElement).display,
    ).toBe("flex");
    expect(getFieldContainer("Mask CpG by coverage").parentElement).not.toBe(
      getFieldContainer("Minimum").parentElement,
    );
  });

  it("disables every host source while keeping visual settings editable", () => {
    const { updateTrack } = renderSettings(config, "host");
    const urlLabels = [
      "Plus-strand CpG URL",
      "Plus-strand CHG URL",
      "Plus-strand CHH URL",
      "Plus-strand Depth URL",
      "Minus-strand CpG URL",
      "Minus-strand CHG URL",
      "Minus-strand CHH URL",
      "Minus-strand Depth URL",
    ];

    expect(urlLabels.every((label) => getInput(label).disabled)).toBe(true);
    expect(getInput("CpG color").disabled).toBe(false);
    expect(getInput("Minimum").disabled).toBe(false);

    clickInput("Mask CpG by coverage");
    expect(
      Array.from(
        container!.querySelectorAll<HTMLButtonElement>('button[aria-label^="Set "]'),
      ).every((button) => button.disabled),
    ).toBe(true);
    expect(updateTrack).toHaveBeenCalledWith({ config: { maskCpgByCoverage: false } });
  });

  it("updates nested values while preserving their siblings", () => {
    vi.useFakeTimers();
    const { updateTrack } = renderSettings();

    updateInput("Plus-strand CpG URL", "UPDATED_PLUS_CPG_URL");
    updateInput("Plus-strand CHG URL", "UPDATED_PLUS_CHG_URL");
    updateInput("Depth color", "#663399");
    blurInput("Depth color");
    updateInput("CHH color", "#112233");
    blurInput("CHH color");
    clickInput("Mask CpG by coverage");
    act(() =>
      container
        ?.querySelector<HTMLButtonElement>('button[aria-label="Set Plus-strand CpG URL"]')
        ?.click(),
    );
    act(() =>
      container
        ?.querySelector<HTMLButtonElement>('button[aria-label="Set Plus-strand CHG URL"]')
        ?.click(),
    );
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(updateTrack.mock.calls).toEqual([
      [{ config: { colors: { ...config.colors, depth: "#663399" } } }],
      [{ config: { colors: { ...config.colors, chh: "#112233", depth: "#663399" } } }],
      [{ config: { maskCpgByCoverage: false } }],
      [
        {
          config: {
            urls: {
              ...config.urls,
              plusStrand: {
                ...config.urls.plusStrand,
                cpg: { url: "UPDATED_PLUS_CPG_URL" },
              },
            },
          },
        },
      ],
      [
        {
          config: {
            urls: {
              ...config.urls,
              plusStrand: {
                ...config.urls.plusStrand,
                cpg: { url: "UPDATED_PLUS_CPG_URL" },
                chg: { url: "UPDATED_PLUS_CHG_URL" },
              },
            },
          },
        },
      ],
    ]);
  });

  it("does not replay accepted edits after restoring an earlier config reference", () => {
    vi.useFakeTimers();
    const baselineTrack = createMethylCTrack(config);
    const advancedTrack = {
      ...baselineTrack,
      config: {
        ...baselineTrack.config,
        colors: { ...baselineTrack.config.colors, cpg: "#000000" },
      },
    };
    const updateTrack = vi.fn<
      (update: TrackUpdate<MethylCConfig, MethylCTooltipItem>) => TrackMutationResult
    >(() => ({ ok: true }));

    renderControlledSettings(baselineTrack, updateTrack);
    updateInput("Plus-strand CpG URL", "ACCEPTED_PLUS_CPG_URL");
    act(() =>
      container
        ?.querySelector<HTMLButtonElement>('button[aria-label="Set Plus-strand CpG URL"]')
        ?.click(),
    );
    act(() => {
      vi.advanceTimersByTime(300);
    });
    renderControlledSettings(advancedTrack, updateTrack);
    renderControlledSettings(baselineTrack, updateTrack);
    updateInput("Plus-strand CHG URL", "RESTORED_C0_CHG_URL");
    act(() =>
      container
        ?.querySelector<HTMLButtonElement>('button[aria-label="Set Plus-strand CHG URL"]')
        ?.click(),
    );
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(updateTrack).toHaveBeenLastCalledWith({
      config: {
        urls: {
          ...baselineTrack.config.urls,
          plusStrand: {
            ...baselineTrack.config.urls.plusStrand,
            chg: { url: "RESTORED_C0_CHG_URL" },
          },
        },
      },
    });
  });

  it("retains the first bound through a focus transition and commits the pair on Enter", () => {
    vi.useFakeTimers();
    const { updateTrack } = renderSettings({ ...config, range: undefined });

    focusInput("Minimum");
    updateInput("Minimum", "0");
    focusInput("Maximum");

    expect(updateTrack).not.toHaveBeenCalled();
    expect(getInput("Minimum").value).toBe("0");
    expect(getInput("Maximum").value).toBe("");
    expect(container?.textContent).toContain("Enter both minimum and maximum.");

    updateInput("Maximum", "10");
    keyDownInput("Maximum", "Enter");

    expect(updateTrack).toHaveBeenLastCalledWith({ config: { range: { min: 0, max: 10 } } });
  });

  it("requires both manually entered bounds and clears the pair with the automatic action", () => {
    vi.useFakeTimers();
    const { updateTrack } = renderSettings();

    updateInput("Minimum", "");
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(updateTrack).not.toHaveBeenCalled();
    expect(getInput("Minimum").value).toBe("");
    expect(getInput("Maximum").value).toBe("8");

    act(() => getAutomaticRangeButton().click());

    expect(updateTrack).toHaveBeenLastCalledWith({ config: { range: undefined } });
  });
});

function renderSettings(initialConfig = config, source: TrackSource = "user") {
  const updateTrack = vi.fn<
    (update: TrackUpdate<MethylCConfig, MethylCTooltipItem>) => TrackMutationResult
  >(() => ({ ok: true }));
  const trackStore = createTrackStore({
    modules: [methylCModule],
    tracks: [createMethylCTrack(initialConfig, "methylc", source)],
  });
  const applyUpdate = trackStore.getState().updateTrack;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  const rerender = (nextConfig: MethylCConfig) => {
    act(() => {
      trackStore.getState().updateTrack<MethylCConfig>("methylc", { config: nextConfig });
    });
  };

  act(() => {
    root?.render(
      <MethylCSettingsHarness
        trackStore={trackStore}
        updateTrack={(update) => {
          const result = updateTrack(update);
          if (result.ok) {
            applyUpdate("methylc", update);
          }
          return result;
        }}
      />,
    );
  });
  return { rerender, trackStore, updateTrack };
}

function createMethylCTrack(
  initialConfig: MethylCConfig,
  id = "methylc",
  source: TrackSource = "user",
) {
  return methylCModule.create({
    base: {
      id,
      title: "MethylC",
      height: 80,
      color: "#000000",
    },
    source,
    config: initialConfig,
  });
}

function renderControlledSettings(
  track: TrackInstance<MethylCConfig, MethylCTooltipItem>,
  updateTrack: (update: TrackUpdate<MethylCConfig, MethylCTooltipItem>) => TrackMutationResult,
) {
  if (!container) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  act(() =>
    root?.render(
      <MethylCSettings
        displayOptions={["full"]}
        updateTracksOfType={() => ({ ok: true })}
        track={track}
        updateTrack={updateTrack}
      />,
    ),
  );
}

function MethylCSettingsHarness({
  trackStore: useTrackStore,
  updateTrack,
}: {
  trackStore: TrackStoreInstance;
  updateTrack: (update: TrackUpdate<MethylCConfig, MethylCTooltipItem>) => TrackMutationResult;
}) {
  const track = useTrackStore((state) => state.getTrack("methylc")) as
    | TrackInstance<MethylCConfig, MethylCTooltipItem>
    | undefined;
  if (!track) {
    throw new Error("MethylC track not found");
  }
  return (
    <MethylCSettings
      displayOptions={["full"]}
      updateTracksOfType={() => ({ ok: true })}
      track={track}
      updateTrack={updateTrack}
    />
  );
}

function getInput(label: string) {
  const input = Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
  if (!input) {
    throw new Error(`Could not find input labeled ${label}`);
  }
  return input;
}

function getFieldContainer(label: string) {
  const input = getInput(label);
  const field = input.closest<HTMLElement>(".MuiFormControl-root, .MuiFormControlLabel-root");
  if (!field) {
    throw new Error(`Could not find field container for ${label}`);
  }
  return input.type === "url" ? field.parentElement! : field;
}

function updateInput(label: string, value: string) {
  const input = getInput(label);
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!valueSetter) {
    throw new Error("Input value setter is unavailable");
  }
  act(() => {
    valueSetter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function blurInput(label: string) {
  act(() => {
    getInput(label).dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
}

function clickInput(label: string) {
  act(() => getInput(label).click());
}

function focusInput(label: string) {
  act(() => getInput(label).focus());
}

function keyDownInput(label: string, key: string) {
  act(() => {
    getInput(label).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
  });
}

function getAutomaticRangeButton() {
  const button = Array.from(container?.querySelectorAll("button") ?? []).find(
    (candidate) => candidate.textContent === "Use automatic range",
  );
  if (!button) {
    throw new Error("Could not find the automatic range button");
  }
  return button;
}
