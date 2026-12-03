// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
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
      assembly: { id: "test", chromosomes: { chr1: 10000 } },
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

    const createReplacement = () =>
      trackStore
        .getState()
        .moveTrackItem({ kind: "track", id: "three" }, { groupWithTrackId: "four" });
    if (removal === "menu extraction") {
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
        if (removal === "batched ID reuse") expect(createReplacement()).toEqual({ ok: true });
      });
    }
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    if (removal !== "batched ID reuse") {
      expect(trackStore.getState().trackSets).toEqual([]);
      await probe.measure(() => expect(createReplacement()).toEqual({ ok: true }));
    }
    expect(trackStore.getState().trackSets).toEqual([
      { id: "track-set-1", title: "Track set 1", trackIds: ["four", "three"], visible: true },
    ]);
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    await chooseTrackSetAction(probe, "Track set 1", "Settings for track set Track set 1");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      "Configure Track set 1",
    );
  },
);
