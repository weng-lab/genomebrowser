// @vitest-environment jsdom
import { mountView, interact, type MountedView } from "@weng-lab/render-probe/mount";
import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { standardRepeatFile } from "../fixtures/repeatMaskerStandard";
import { exampleBigRmsk } from "../fixtures/bigRmsk";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import { repeatMaskerModule as module } from "@weng-lab/genomebrowser-tracks/repeatmasker";
import { requestUrl, serveRepeatMasker, sources } from "../fixtures/repeatMasker";
// jsdom has no SVG geometry. A tooltip measures itself on the animation frame after a hover.
Object.defineProperty(SVGElement.prototype, "getBBox", {
  configurable: true,
  value: () => ({ x: 0, y: 0, width: 100, height: 20 }),
});
let mountedView: MountedView | undefined;
afterEach(() => {
  mountedView?.unmount();
  vi.unstubAllGlobals();
});
it("switches settings and views without losing display, callbacks, or source-specific settings", async () => {
  const fetch = serveRepeatMasker(),
    onClick = vi.fn();
  const browserStore = createBrowserStore({
    assembly: { id: "hg38", chromosomes: { chr1: 248956422 } },
    region: { chromosome: "chr1", start: 0, end: 3000 },
    trackWidth: 1000,
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create(
        { base: { id: "repeats", title: "RepeatMasker", display: "pack" }, config: { sources } },
        { onClick },
      ),
    ],
  });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  expect(document.querySelectorAll("[data-repeatmasker-block]")).toHaveLength(11);
  const count = fetch.mock.calls.length;
  await interact(() =>
    trackStore.getState().updateTrack("repeats", {
      config: { showLabels: false, showStrandArrows: false, highlightClassOnHover: false },
    }),
  );

  expect(document.querySelector("[data-repeatmasker-label]")).toBeNull();
  expect(
    document.querySelector("[data-repeatmasker-arrows]")?.getAttribute("data-repeatmasker-arrows"),
  ).toBe("false");
  expect(fetch).toHaveBeenCalledTimes(count);
  await interact(() =>
    document
      .querySelector("[data-repeatmasker-repeat]")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
  expect(onClick).toHaveBeenLastCalledWith(
    expect.objectContaining({ repClass: "SINE", swScore: 2500 }),
    expect.objectContaining({
      type: "repeatmasker",
      config: expect.objectContaining({ view: "standard", showLabels: false }),
    }),
  );
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { view: "joined" } }),
  );

  expect(document.querySelector("[data-repeatmasker-block]")).toBeNull();
  expect(document.querySelectorAll("[data-bigrmsk-block]")).toHaveLength(2);
  expect(document.querySelector("[data-bigrmsk-label]")).toBeNull();
  await interact(() =>
    document
      .querySelector("[data-bigrmsk-repeat]")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
  expect(onClick).toHaveBeenLastCalledWith(
    expect.objectContaining({ repeatClass: "LINE", blockSizes: [10, 20, -5, 20, 30] }),
    expect.objectContaining({
      type: "repeatmasker",
      base: expect.objectContaining({ display: "pack" }),
      config: expect.objectContaining({ view: "joined" }),
    }),
  );
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { view: "standard" } }),
  );
  expect(document.querySelectorAll("[data-repeatmasker-block]")).toHaveLength(11);
  expect(trackStore.getState().getTrack("repeats")).toMatchObject({
    base: { display: "pack" },
    config: {
      showLabels: false,
      showStrandArrows: false,
      highlightClassOnHover: false,
      showUnalignedExtents: true,
    },
  });
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { base: { display: "dense" } }),
  );

  const coverage = document.querySelectorAll("[data-repeatmasker-summary]");
  expect(coverage.length).toBeGreaterThan(1);
  await interact(() => coverage[1].dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(onClick).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: "summary", mean: 2 }),
    expect.objectContaining({
      type: "repeatmasker",
      base: expect.objectContaining({ display: "dense" }),
    }),
  );
});

it("cancels a pending source switch and ignores its late response", async () => {
  const network = serveRepeatMasker();
  let resolve!: () => void;
  const release = {
    promise: new Promise<void>((done) => {
      resolve = done;
    }),
    resolve: () => resolve(),
  };
  const pending: AbortSignal[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (requestUrl(input) === sources.joined) {
      if (init?.signal) pending.push(init.signal);
      await release.promise;
    }
    return network(input, init);
  });
  const browserStore = createBrowserStore({
    assembly: { id: "hg38", chromosomes: { chr1: 248956422 } },
    region: { chromosome: "chr1", start: 0, end: 3000 },
    trackWidth: 1000,
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create({
        base: { id: "repeats", title: "RepeatMasker", display: "pack" },
        config: { sources },
      }),
    ],
  });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { view: "joined" } }),
  );
  expect(pending.length).toBeGreaterThan(0);
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { view: "standard" } }),
  );
  expect(pending.every((signal) => signal.aborted)).toBe(true);
  await interact(() => release.resolve());
  expect(document.querySelectorAll("[data-repeatmasker-block]")).toHaveLength(11);
  expect(document.querySelector("[data-bigrmsk-block]")).toBeNull();
});

it("keeps Joined summary interactions and tooltips distinct across view changes", async () => {
  serveRepeatMasker(standardRepeatFile, exampleBigRmsk);
  const onClick = vi.fn();
  const onHover = vi.fn();
  const browserStore = createBrowserStore({
    assembly: { id: "hg38", chromosomes: { chr1: 248956422 } },
    region: { chromosome: "chr1", start: 0, end: 60000 },
    trackWidth: 1000,
  });
  const track = module.create(
    {
      base: { id: "repeats", title: "RepeatMasker", display: "dense" },
      config: { sources, maxDetailBases: 100 },
    },
    { onClick, onHover },
  );
  const trackStore = createTrackStore({ modules: [module], tracks: [track] });
  mountedView = await mountView(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  await interact(() =>
    trackStore.getState().updateTrack("repeats", { config: { view: "joined" } }),
  );
  // jsdom lacks SVG coordinate transforms used by the real tooltip positioner.
  const svg = document.querySelector<SVGSVGElement>("#browserSVG")!;
  const svgPoint = { x: 0, y: 0, matrixTransform: () => ({ x: svgPoint.x, y: svgPoint.y }) };
  const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: () => matrix };
  Object.assign(svg, { createSVGPoint: () => svgPoint, getScreenCTM: () => matrix });
  const cells = document.querySelectorAll("[data-repeatmasker-summary]");
  expect(cells.length).toBeGreaterThan(0);
  expect(cells.length).toBeLessThanOrEqual(2000);
  await interact(() => {
    cells[0].dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    cells[0].dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });

  for (const callback of [onHover, onClick]) {
    expect(callback).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "joined-summary" }),
      expect.objectContaining({ config: expect.objectContaining({ view: "joined" }) }),
    );
  }
  const Tooltip = module.tooltipComponent!;
  const tip = renderToStaticMarkup(
    <Tooltip
      item={onClick.mock.lastCall![0]}
      context={{ ...track, config: { ...track.config, view: "standard" }, metadata: {} }}
    />,
  );
  expect(tip).toContain("Joined repeat coverage summary");
  expect(tip).toContain("visualization bounds");
  expect(tip).toContain("not exact aligned-fragment coverage");
});
