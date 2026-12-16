// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { bigBedModule } from "@weng-lab/genomebrowser-tracks/bigbed";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { hoverSignal } from "../core/signalHover";
import { mountTrack } from "../mountTrack";
import type { MountedTrack } from "../mountTrack";

const region = { chromosome: "chr1", start: 0, end: 100 };
const track = { base: { id: "track", title: "Track" }, config: { url: "first" } };

async function changeSource(view: MountedTrack, fetch: Mock) {
  const dialog = await view.openSettings();
  const input = dialog.querySelector<HTMLInputElement>('input[type="url"]')!;
  const source = () => view.trackStore.getState().getTrack("track")?.config.url;
  await view.settle(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      input,
      "second",
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await view.settle(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  expect(input.value).toBe("second");
  expect(source()).toBe("first");
  expect(fetch).toHaveBeenCalledOnce();

  await view.settle(() =>
    dialog.querySelector<HTMLButtonElement>('button[aria-label="Set URL"]')!.click(),
  );
  expect(source()).toBe("second");
}

it("keeps a BigWig draft out of the fetcher until Set, then shows the new signal", async () => {
  const fetch = vi.fn<typeof bigWigModule.fetch>(async ({ track }) => [
    { kind: "value", ...region, value: track.config.url === "first" ? 2 : 7 },
  ]);
  const view = await mountTrack({ module: { ...bigWigModule, fetch }, track, region, width: 100 });
  expect(await hoverSignal(view, 10, 100)).toBe("Signal2.00");
  await changeSource(view, fetch);
  expect(fetch.mock.calls.map(([{ track }]) => track.config.url)).toEqual(["first", "second"]);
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
  expect(await hoverInterval()).toBe("firstLocationchr1:1–100");
  await changeSource(view, fetch);
  expect(fetch.mock.calls.map(([{ track }]) => track.config.url)).toEqual(["first", "second"]);
  expect(await hoverInterval()).toBe("secondLocationchr1:1–100Score2.5");
});
