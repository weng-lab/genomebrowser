// @vitest-environment jsdom
import { mountView, interact, type MountedView } from "@weng-lab/render-probe/mount";
import { afterEach, expect, it, vi } from "vitest";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import { repeatMaskerModule as module } from "@weng-lab/genomebrowser-tracks/repeatmasker";
import { sources } from "../fixtures/repeatMasker";
import { joinedRepeatColumns, serveBigRmsk, singleRepeatFile } from "../fixtures/bigRmsk";

let mountedView: MountedView | undefined;
afterEach(() => {
  mountedView?.unmount();
  vi.unstubAllGlobals();
});

it("changes presentation and labels without re-reading the file and preserves typed click targets", async () => {
  const fetch = serveBigRmsk(singleRepeatFile(joinedRepeatColumns));
  const onClick = vi.fn();
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10000 } },
    region: { chromosome: "chr1", start: 100, end: 200 },
    trackWidth: 1000,
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create(
        {
          base: { id: "repeats", title: "RepeatMasker", display: "pack" },
          config: {
            sources: { ...sources, joined: "https://users.wenglab.org/niship/bigRmskExample.bb" },
            view: "joined",
          },
        },
        { onClick },
      ),
    ],
  });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  expect(document.querySelectorAll("[data-bigrmsk-block]")).toHaveLength(2);
  expect(document.querySelector("[data-bigrmsk-label]")?.textContent).toBe("L1");
  const requestCount = fetch.mock.calls.length;
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { showLabels: false } }),
  );

  expect(document.querySelector("[data-bigrmsk-label]")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(requestCount);
  await interact(() => trackStore.getState().updateTrack("repeats", { base: { display: "full" } }));

  expect(document.querySelectorAll("[data-bigrmsk-context]")).toHaveLength(2);
  await interact(() => {
    document
      .querySelector("[data-bigrmsk-repeat]")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(onClick).toHaveBeenCalledWith(
    expect.objectContaining({
      repeatName: "L1",
      repeatClass: "LINE",
      blockSizes: [10, 20, -5, 20, 30],
    }),
    expect.objectContaining({
      type: "repeatmasker",
      base: expect.objectContaining({ display: "full" }),
    }),
  );
});
