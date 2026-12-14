// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { renderWithProbe } from "@weng-lab/render-probe";
import type { Probe } from "@weng-lab/render-probe";
import { z } from "zod";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
} from "../../src/lib";
import { chooseTrackSetAction } from "../trackSetActions";

const module = defineTrackModule({
  type: "settings-lifecycle",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: () => null },
});

let probe: Probe | undefined;
afterEach(() => {
  probe?.unmount();
  probe = undefined;
});

it.each(["API ungroup", "menu extraction", "delete child", "batched ID reuse"])(
  "closes removed set settings after %s and does not reopen them for a reused ID",
  async (removal) => {
    const trackStore = createTrackStore({
      modules: [module],
      tracks: ["one", "two", "three", "four"].map((id) =>
        module.create({ base: { id, title: id }, config: {} }),
      ),
      trackSets: [{ id: "track-set-1", title: "Original set", trackIds: ["one", "two"] }],
    });
    const browserStore = createBrowserStore({
      assembly: { id: "test", chromosomes: { chr1: 10_000 } },
      region: { chromosome: "chr1", start: 1000, end: 2000 },
      trackWidth: 600,
    });
    probe = await renderWithProbe(
      <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
    );
    await chooseTrackSetAction(probe, "Original set", "Settings for track set Original set");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Original set");
    await probe.measure(() =>
      trackStore.getState().updateTrackSet("track-set-1", { title: "Renamed set" }),
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Renamed set");

    // Generated IDs never repeat, but a host creating sets itself can reuse one.
    const createReplacement = () =>
      trackStore
        .getState()
        .createTrackSet({ id: "track-set-1", title: "Track set 1", trackIds: ["three", "four"] });
    if (removal === "menu extraction") {
      await probe.measure(() =>
        document
          .querySelector('[data-track-drag-handle="one"]')!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      );
      const menu = document.querySelector('[role="menu"]')!;
      await probe.measure(() =>
        menu.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        ),
      );
      expect(document.querySelector('[role="menu"]')).toBeNull();
      expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Renamed set");
      await probe.measure(() =>
        document
          .querySelector('[data-track-drag-handle="one"]')!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      );
      const extract = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (item) => item.textContent === "Remove from track set",
      )!;
      expect(extract).toBeDefined();
      await probe.measure(() => extract.click());
    } else {
      await probe.measure(() => {
        const result =
          removal === "delete child"
            ? trackStore.getState().removeTrack("one")
            : trackStore.getState().ungroupTrackSet("track-set-1");
        expect(result).toEqual({ ok: true });
        if (removal === "batched ID reuse") {
          expect(createReplacement()).toEqual({ ok: true });
        }
      });
    }
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    if (removal !== "batched ID reuse") {
      expect(trackStore.getState().trackSets).toEqual([]);
      await probe.measure(() => expect(createReplacement()).toEqual({ ok: true }));
    }
    expect(trackStore.getState().trackSets).toEqual([
      { id: "track-set-1", title: "Track set 1", trackIds: ["three", "four"], visible: true },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await chooseTrackSetAction(probe, "Track set 1", "Settings for track set Track set 1");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Configure Track set 1",
    );
  },
);

it("sorts only the selected set by child metadata and respects pinning", async () => {
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 1000, end: 2000 },
    trackWidth: 600,
  });
  const trackSet = {
    id: "ranked",
    title: "Ranked",
    trackIds: ["low", "missing", "high"],
    allowTrackTransfer: false,
  };
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create({ base: { id: "before", title: "Before" }, config: {}, metadata: { Rank: 0 } }),
      module.create({ base: { id: "low", title: "Low" }, config: {}, metadata: { Rank: 2 } }),
      module.create({ base: { id: "missing", title: "Missing" }, config: {} }),
      module.create({ base: { id: "high", title: "High" }, config: {}, metadata: { Rank: 10 } }),
      module.create({ base: { id: "after", title: "After" }, config: {}, metadata: { Rank: 20 } }),
    ],
    trackSets: [trackSet],
    hiddenTrackIds: ["high"],
  });
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  await chooseTrackSetAction(probe, "Ranked", "Settings for track set Ranked");
  const choose = async (label: string, value: string) => {
    const select = [...document.querySelectorAll<HTMLElement>('dialog [role="combobox"]')].find(
      (element) =>
        element
          .getAttribute("aria-labelledby")
          ?.split(" ")
          .some((id) => document.getElementById(id)?.textContent === label),
    )!;
    await probe!.measure(() =>
      select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })),
    );
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (element) => element.textContent === value,
    )!;
    await probe!.measure(() => option.click());
  };
  await choose("Sort by", "Rank");
  await choose("Direction", "Descending");
  const button = [...document.querySelectorAll<HTMLButtonElement>("dialog button")].find(
    (element) => element.textContent === "Sort tracks in set",
  )!;
  const before = trackStore.getState();
  await probe.measure(() => button.click());
  expect(trackStore.getState().order).toEqual(["before", "high", "low", "missing", "after"]);
  expect(trackStore.getState().trackSets).toBe(before.trackSets);
  expect(trackStore.getState().hiddenTrackIds).toEqual(["high"]);
  expect(
    [...document.querySelectorAll('dialog input[aria-label^="Show "]')].map((input) =>
      input.getAttribute("aria-label"),
    ),
  ).toEqual(["Show High", "Show Low", "Show Missing"]);

  await probe.measure(() => trackStore.getState().setPinnedTrackIds(["low"]));
  expect(button.disabled).toBe(true);
  const pinned = trackStore.getState().order;
  expect(trackStore.getState().sortTrackSet("ranked", [])).toMatchObject({
    ok: false,
    code: "INTERACTION_BLOCKED",
  });
  expect(trackStore.getState().order).toBe(pinned);
});
