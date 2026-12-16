// @vitest-environment jsdom

import type { TrackMutationResult, TrackSource, TrackUpdate } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import type { BigWigConfig } from "@weng-lab/genomebrowser-tracks/bigwig";
import { TrackSettingsColorFieldProvider } from "@weng-lab/genomebrowser-tracks/shared";
import type {
  SignalPoint,
  TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import { act } from "react";
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const BigWigSettings = bigWigModule.settingsComponent!;

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const config: BigWigConfig = {
  url: "YOUR_URL_HERE",
  fillWithZero: false,
  yRange: { min: -2, max: 8 },
  showClampIndicators: true,
  clampIndicatorColor: "#ff0000",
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

describe("BigWig settings", () => {
  it("shows a host's color control in place of each color field, committing through it", () => {
    function HostColorField({ label, value, onCommit }: TrackSettingsColorFieldProps) {
      return (
        <button type="button" onClick={() => onCommit("#123456")}>
          {label}: {value}
        </button>
      );
    }
    const updateTrack = renderSettings(config, "user", HostColorField);

    expect(findInput("Clamp indicator color")).toBeUndefined();
    const buttons = [...(container?.querySelectorAll("button") ?? [])];
    const button = (text: string) => buttons.find((element) => element.textContent === text);
    act(() => button("Color: #2266aa")?.click());
    expect(updateTrack).toHaveBeenLastCalledWith({ base: { color: "#123456" } });
    act(() => button("Clamp indicator color: #ff0000")?.click());
    expect(updateTrack).toHaveBeenLastCalledWith({ config: { clampIndicatorColor: "#123456" } });
  });

  it("refuses a host control's commits while its field is disabled", () => {
    let commit: ((color: string) => TrackMutationResult) | undefined;
    function HostColorField({ label, onCommit }: TrackSettingsColorFieldProps) {
      if (label === "Clamp indicator color") {
        commit = onCommit;
      }
      return null;
    }
    const updateTrack = renderSettings(
      { ...config, showClampIndicators: false },
      "user",
      HostColorField,
    );

    expect(commit?.("#123456")).toMatchObject({ ok: false, code: "INTERACTION_BLOCKED" });
    expect(updateTrack).not.toHaveBeenCalled();
  });

  it("disables a host source without locking rendering settings", () => {
    const updateTrack = renderSettings(config, "host");

    expect(getInput("URL").disabled).toBe(true);
    expect(getInput("Minimum").disabled).toBe(false);
    expect(getInput("Clamp indicator color").disabled).toBe(false);

    clickInput("Fill missing values with zero");
    expect(updateTrack).toHaveBeenCalledWith({ config: { fillWithZero: true } });
  });

  it("updates scalar options and preserves both y-axis bounds", () => {
    vi.useFakeTimers();
    const updateTrack = renderSettings();

    updateInput("URL", "YOUR_OTHER_URL_HERE");
    clickInput("Fill missing values with zero");
    updateInput("Clamp indicator color", "#663399");
    blurInput("Clamp indicator color");
    clickInput("Show clamp indicators");
    updateInput("Minimum", "-1.5");
    updateInput("Maximum", "12");
    act(() => getOptionalButton("Set URL")?.click());
    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(updateTrack.mock.calls).toEqual([
      [{ config: { fillWithZero: true } }],
      [{ config: { clampIndicatorColor: "#663399" } }],
      [{ config: { showClampIndicators: false } }],
      [{ config: { url: "YOUR_OTHER_URL_HERE" } }],
      [{ config: { yRange: { min: -1.5, max: 12 } } }],
    ]);
  });

  it.each([
    { label: "Minimum", value: "0", expected: { min: 0 } },
    { label: "Maximum", value: "10", expected: { max: 10 } },
  ])("commits just the $label on blur", ({ label, value, expected }) => {
    const updateTrack = renderSettings({ ...config, yRange: undefined });
    updateInput(label, value);
    blurInput(label);
    expect(updateTrack).toHaveBeenCalledExactlyOnceWith({ config: { yRange: expected } });
  });

  it("commits undefined when both y-axis bounds are blank", () => {
    const updateTrack = renderSettings();

    act(() => getAutomaticRangeButton().click());

    expect(updateTrack).toHaveBeenCalledWith({ config: { yRange: undefined } });
    expect(getInput("Minimum").value).toBe("");
    expect(getInput("Maximum").value).toBe("");
  });

  it("preserves an invalid explicit pair and shows an error without committing it", () => {
    vi.useFakeTimers();
    const updateTrack = renderSettings({ ...config, yRange: undefined });

    updateInput("Minimum", "10");
    updateInput("Maximum", "5");
    blurInput("Maximum");

    expect(updateTrack).not.toHaveBeenCalled();
    expect(getInput("Minimum").value).toBe("10");
    expect(getInput("Maximum").value).toBe("5");
    expect(container?.textContent).toContain("Minimum must be less than maximum.");
    expect(getInput("Minimum").getAttribute("aria-invalid")).toBe("true");
    expect(getInput("Maximum").getAttribute("aria-invalid")).toBe("true");
    const minimumDescription = getInput("Minimum").getAttribute("aria-describedby");
    const maximumDescription = getInput("Maximum").getAttribute("aria-describedby");
    expect(minimumDescription).toBeTruthy();
    expect(maximumDescription).toBe(minimumDescription);
    expect(document.getElementById(minimumDescription ?? "")?.textContent).toBe(
      "Minimum must be less than maximum.",
    );
    expect(
      Array.from(container?.querySelectorAll("p") ?? []).filter(
        (element) => element.textContent === "Minimum must be less than maximum.",
      ),
    ).toHaveLength(1);
  });

  it("disables the complete clamp color control when clamp indicators are hidden", () => {
    const updateTrack = renderSettings({ ...config, showClampIndicators: false });

    const color = getInput("Clamp indicator color");
    expect(color.disabled).toBe(true);
    expect(getButton("Open Clamp indicator color color picker").disabled).toBe(true);
    expect(getOptionalButton("Clear Clamp indicator color")).toBeUndefined();
    expect(updateTrack).not.toHaveBeenCalled();
  });
});

function renderSettings(
  initialConfig = config,
  source: TrackSource = "user",
  hostColorField?: ComponentType<TrackSettingsColorFieldProps>,
) {
  const updateTrack = vi.fn<
    (update: TrackUpdate<BigWigConfig, SignalPoint>) => TrackMutationResult
  >(() => ({ ok: true }));
  const track = bigWigModule.create({
    base: {
      id: "signal",
      title: "Signal",
      height: 80,
      color: "#2266aa",
    },
    source,
    config: initialConfig,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const settings = (
    <BigWigSettings
      displayOptions={["full"]}
      updateTracksOfType={() => ({ ok: true })}
      track={track}
      updateTrack={updateTrack}
    />
  );
  act(() => {
    root?.render(
      hostColorField ? (
        <TrackSettingsColorFieldProvider component={hostColorField}>
          {settings}
        </TrackSettingsColorFieldProvider>
      ) : (
        settings
      ),
    );
  });
  return updateTrack;
}

function findInput(label: string) {
  return Array.from(container?.querySelectorAll<HTMLInputElement>("input") ?? []).find(
    (candidate) =>
      Array.from(candidate.labels ?? []).some(
        (element) => element.textContent?.replace("*", "").trim() === label,
      ),
  );
}

function getInput(label: string) {
  const input = findInput(label);
  if (!input) {
    throw new Error(`Could not find input labeled ${label}`);
  }
  return input;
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

function getAutomaticRangeButton() {
  const button = Array.from(container?.querySelectorAll("button") ?? []).find(
    (candidate) => candidate.textContent === "Use automatic range",
  );
  if (!button) {
    throw new Error("Could not find the automatic range button");
  }
  return button;
}

function getButton(name: string) {
  const button = getOptionalButton(name);
  if (!button) {
    throw new Error(`Could not find button named ${name}`);
  }
  return button;
}

function getOptionalButton(name: string) {
  return Array.from(document.body.querySelectorAll<HTMLButtonElement>("button")).find(
    (candidate) => candidate.getAttribute("aria-label") === name,
  );
}

function clickInput(label: string) {
  act(() => getInput(label).click());
}
