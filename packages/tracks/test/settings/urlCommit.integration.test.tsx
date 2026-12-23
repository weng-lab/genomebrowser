// @vitest-environment jsdom
import { afterEach, expect, it, vi, type Mock } from "vitest";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { methylCModule, type MethylCConfig } from "@weng-lab/genomebrowser-tracks/methylc";
import { hoverSignal } from "../core/signalHover";
import { singleRecordBigBed } from "../fixtures/bigBed";
import { readerFixture, requestUrl, serveRanges } from "../fixtures/rangeHost";
import { mountTrack, type MountedTrack } from "../mountTrack";

const region = { chromosome: "chr1", start: 0, end: 100 };
const track = { base: { id: "track", title: "Track" }, config: { url: "first" } };
const second = "https://example.test/second";

afterEach(() => vi.unstubAllGlobals());

/** Changes the track's URL in its settings to a file that can't be reached, then to `file`. */
async function changeSource(view: MountedTrack, fetch: Mock, file: Uint8Array) {
  serveRanges((url) => (url === second ? file : 404));
  const dialog = await view.openSettings();
  const input = dialog.querySelector<HTMLInputElement>('input[type="url"]')!;
  const source = () => view.trackStore.getState().getTrack("track")?.config.url;
  const enter = async (url: string) => {
    await view.settle(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, url);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await view.settle(() =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
  };
  await enter("https://example.test/missing");
  await vi.waitFor(() => expect(dialog.textContent).toContain("returned HTTP 404"));
  expect(source()).toBe("first");
  expect(fetch).toHaveBeenCalledOnce();

  await enter(second);
  await view.settle(() => vi.waitFor(() => expect(source()).toBe(second)));
}

it("keeps a BigWig URL out of the fetcher until its file passes, then shows the new signal", async () => {
  const fetch = vi.fn<typeof bigWigModule.fetch>(async ({ track }) => [
    { kind: "value", ...region, value: track.config.url === "first" ? 2 : 7 },
  ]);
  const view = await mountTrack({ module: { ...bigWigModule, fetch }, track, region, width: 100 });
  expect(await hoverSignal(view, 10, 100)).toBe("Signal2.00");
  await changeSource(view, fetch, readerFixture("bigwig/basic.bw"));
  expect(fetch.mock.calls.map(([{ track }]) => track.config.url)).toEqual(["first", second]);
  expect(await hoverSignal(view, 10, 100)).toBe("Signal7.00");
});

it("applies a BigBed source change to the plotted intervals", async () => {
  const fetch = vi.fn<typeof bigBedModule.fetch>(async ({ track }) => [
    {
      ...region,
      fields: [],
      name: track.config.url,
      score: track.config.url === "first" ? undefined : 2.5,
    },
  ]);
  const view = await mountTrack({ module: { ...bigBedModule, fetch }, track, region });
  const hoverInterval = () =>
    view.hover(view.content.querySelector('rect:not([fill="transparent"])')!);
  expect(await hoverInterval()).toBe("firstLocationchr1:1-100");
  await changeSource(view, fetch, singleRecordBigBed(["a", "0", "+", "0", "0", "0"]));
  expect(fetch.mock.calls.map(([{ track }]) => track.config.url)).toEqual(["first", second]);
  expect(await hoverInterval()).toBe(`${second}Locationchr1:1-100Score2.5`);
});

it("keeps every methylC file chosen while another's check ran as the settings closed and opened", async () => {
  const strand = () => ({
    cpg: { url: "old" },
    chg: { url: "old" },
    chh: { url: "old" },
    depth: { url: "old" },
  });
  const view = await mountTrack({
    module: methylCModule,
    track: {
      base: { id: "track", title: "Track" },
      config: { urls: { plusStrand: strand(), minusStrand: strand() } },
    },
    region,
  });
  const file = readerFixture("bigwig/basic.bw");
  const serve = serveRanges(() => file).getMockImplementation()!;
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const slow = "https://example.test/slow";
  vi.stubGlobal("fetch", async (...request: Parameters<typeof fetch>) => {
    if (requestUrl(request[0]) === slow) await held;
    return serve(...request);
  });
  const type = async (dialog: Element, index: number, url: string) => {
    const input = dialog.querySelectorAll<HTMLInputElement>('input[type="url"]')[index];
    await view.settle(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, url);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await view.settle(() =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
  };
  const urls = () => {
    const { config } = view.trackStore.getState().getTrack("track")!;
    const { plusStrand, minusStrand } = (config as MethylCConfig).urls;
    return [plusStrand.cpg.url, minusStrand.depth.url];
  };

  const dialog = await view.openSettings();
  await type(dialog, 0, slow);
  await view.settle(() =>
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Close settings"]')!.click(),
  );
  await type(await view.openSettings(), 7, second);
  await vi.waitFor(() => expect(urls()).toEqual(["old", second]));
  answer();
  await vi.waitFor(() => expect(urls()[0]).toBe(slow));
  expect(urls()).toEqual([slow, second]);
});
