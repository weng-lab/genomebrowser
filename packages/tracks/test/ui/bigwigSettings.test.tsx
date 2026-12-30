// @vitest-environment jsdom
import type { TrackMutationResult } from "@weng-lab/genomebrowser";
import { bigWigModule, type BigWigConfig } from "@weng-lab/genomebrowser-tracks/bigwig";
import {
  TrackSettingsColorFieldProvider,
  type TrackSettingsColorFieldProps,
} from "@weng-lab/genomebrowser-tracks/shared";
import { act, type ComponentType } from "react";
import { expect, it } from "vitest";
import { mountTrack } from "../mountTrack";
import { button, enter, field, typeInto } from "../settings/fields";

async function openSignal(
  config: Partial<BigWigConfig> = {},
  hostColor?: ComponentType<TrackSettingsColorFieldProps>,
) {
  const view = await mountTrack({
    module: bigWigModule,
    track: {
      base: { id: "signal", title: "Signal", color: "#2266aa" },
      source: "host",
      config: {
        url: "YOUR_URL_HERE",
        showClampIndicators: true,
        clampIndicatorColor: "#ff0000",
        ...config,
      },
    },
    data: [],
    region: { chromosome: "chr1", start: 0, end: 100 },
    wrap:
      hostColor &&
      ((browser) => (
        <TrackSettingsColorFieldProvider component={hostColor}>
          {browser}
        </TrackSettingsColorFieldProvider>
      )),
  });
  const dialog = await view.openSettings();
  const stored = () => bigWigModule.validate(view.trackStore.getState().getTrack("signal"));
  return { dialog, stored, input: (label: string) => field(dialog, label) };
}

it("commits through a host color control but rejects its edits to disabled fields", async () => {
  let result: TrackMutationResult | undefined;
  function Swatch({ label, value, onCommit }: TrackSettingsColorFieldProps) {
    return (
      <button
        type="button"
        onClick={() => {
          result = onCommit(value === "#123456" ? "#AAAAAA" : "#123456");
        }}
      >
        {label}: {value}
      </button>
    );
  }
  const { dialog, stored, input } = await openSignal({}, Swatch);
  act(() => button(dialog, "Color: #2266aa").click());
  act(() => button(dialog, "Clamp indicator color: #ff0000").click());
  expect(stored().base.color).toBe("#123456");
  expect(stored().config.clampIndicatorColor).toBe("#123456");

  act(() => input("Show clamp indicators").click());
  act(() => button(dialog, "Clamp indicator color: #123456").click());
  expect(result).toMatchObject({ ok: false, code: "INTERACTION_BLOCKED" });
  expect(stored().config.clampIndicatorColor).toBe("#123456");
});

it("keeps display edits when the host owns the file and the clamp color becomes disabled", async () => {
  const { dialog, input, stored } = await openSignal();
  expect(input("URL").disabled).toBe(true);
  act(() => input("Fill missing values with zero").click());
  await enter(input("Clamp indicator color"), "#663399");
  act(() => input("Show clamp indicators").click());
  expect(input("Clamp indicator color").disabled).toBe(true);
  expect(button(dialog, "Open Clamp indicator color color picker").disabled).toBe(true);
  expect(stored().config).toMatchObject({
    fillWithZero: true,
    showClampIndicators: false,
    clampIndicatorColor: "#663399",
  });
});

it.each([
  { label: "Minimum", value: "0", bound: { min: 0 } },
  { label: "Maximum", value: "10", bound: { max: 10 } },
])("keeps a lone $label until automatic range is restored", async ({ label, value, bound }) => {
  const { dialog, input, stored } = await openSignal();
  const target = input(label);
  act(() => target.focus());
  typeInto(target, value);
  act(() => target.blur());
  expect(stored().config.yRange).toEqual(bound);
  act(() => button(dialog, "Use automatic range").click());
  expect(stored().config.yRange).toBeUndefined();
  expect(target.value).toBe("");
});

it("explains reversed bounds at both inputs and saves the corrected pair", async () => {
  const { input, stored } = await openSignal();
  const minimum = input("Minimum");
  const maximum = input("Maximum");
  typeInto(minimum, "10");
  await enter(maximum, "5");
  expect(stored().config.yRange).toBeUndefined();
  expect(minimum.value).toBe("10");
  expect(maximum.value).toBe("5");
  for (const bound of [minimum, maximum]) {
    expect(bound.getAttribute("aria-invalid")).toBe("true");
    const id = bound.getAttribute("aria-describedby");
    expect(document.getElementById(id!)?.textContent).toBe("Minimum must be less than maximum.");
  }
  await enter(minimum, "-1.5");
  expect(stored().config.yRange).toEqual({ min: -1.5, max: 5 });
});
