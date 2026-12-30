// @vitest-environment jsdom
import { mountView, interact, type MountedView } from "@weng-lab/render-probe/mount";
import { afterEach, expect, it, vi } from "vitest";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import { repeatMaskerModule as module } from "@weng-lab/genomebrowser-tracks/repeatmasker";
import { sources } from "../fixtures/repeatMasker";
import { standardRepeatFile, serveRepeats } from "../fixtures/repeatMaskerStandard";

let mountedView: MountedView | undefined;
afterEach(() => {
  mountedView?.unmount();
  vi.unstubAllGlobals();
});

it("changes presentation and labels without re-reading the file and preserves typed click targets", async () => {
  const fetch = serveRepeats(standardRepeatFile);
  const onClick = vi.fn();
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 248956422 } },
    region: { chromosome: "chr1", start: 0, end: 3000 },
    trackWidth: 1000,
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create(
        {
          base: { id: "repeats", title: "RepeatMasker", display: "pack" },
          config: {
            sources: {
              ...sources,
              standard: "https://users.wenglab.org/niship/hg38_ucsc_std_rmsk.bb",
            },
            view: "standard",
          },
        },
        { onClick },
      ),
    ],
  });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  expect(document.querySelectorAll("[data-repeatmasker-block]")).toHaveLength(11);
  expect(document.querySelector("[data-repeatmasker-label]")?.textContent).toBe("repeat0");
  const requestCount = fetch.mock.calls.length;
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { showLabels: false } }),
  );

  expect(document.querySelector("[data-repeatmasker-label]")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(requestCount);
  await interact(() => trackStore.getState().updateTrack("repeats", { base: { display: "full" } }));

  expect(document.querySelectorAll("[data-repeatmasker-category]")).toHaveLength(10);
  const hoverRequestCount = fetch.mock.calls.length;
  const classLabel = document.querySelector(
    '[data-repeatmasker-class-label="SINE"] [data-repeatmasker-label-hitbox]',
  )!;
  // Hovering a class label is a visual affordance, with no React state or data changes.
  await interact(() => {
    classLabel.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  });

  await interact(() => {
    classLabel.dispatchEvent(
      new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }),
    );
  });

  expect(fetch).toHaveBeenCalledTimes(hoverRequestCount);
  const panRequestCount = fetch.mock.calls.length;
  // A pan within the cached overscan updates positions without another file read.
  await interact(() =>
    browserStore.getState().setRegion({ chromosome: "chr1", start: 100, end: 3100 }),
  );

  expect(fetch).toHaveBeenCalledTimes(panRequestCount);
  await interact(() => {
    document
      .querySelector("[data-repeatmasker-repeat]")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(onClick).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "repeat0",
      repClass: "SINE",
      swScore: 2500,
    }),
    expect.objectContaining({
      type: "repeatmasker",
      base: expect.objectContaining({ display: "full" }),
    }),
  );
});
