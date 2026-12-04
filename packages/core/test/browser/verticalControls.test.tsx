// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
} from "../../src/lib";

const module = defineTrackModule({
  type: "vertical-controls",
  configSchema: z.object({}),
  fetch: async () => null,
  render: { full: () => <rect width={20} height={16} /> },
  settingsComponent: () => <input aria-label="Track settings value" defaultValue="Kept" />,
});
let probe: Probe | undefined;
afterEach(() => {
  probe?.unmount();
  probe = undefined;
});
async function mount() {
  const browserStore = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10000 } },
    region: { chromosome: "chr1", start: 0, end: 1000 },
    trackWidth: 600,
  });
  const trackStore = createTrackStore({
    modules: [module],
    tracks: [
      module.create({ base: { id: "tall", title: "Tall", height: 100 }, config: {} }),
      module.create({ base: { id: "short", title: "Short", height: 16 }, config: {} }),
      module.create({ base: { id: "outside", title: "Outside", height: 100 }, config: {} }),
    ],
    trackSets: [{ id: "set", title: "Signals", trackIds: ["tall", "short"] }],
  });
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browserStore} trackStore={trackStore} />,
  );
  return trackStore;
}
function button(label: string) {
  const element = document.querySelector<HTMLElement>(
    `button[aria-label="${label}"], [role="button"][aria-label="${label}"]`,
  );
  if (!element) throw new Error(`Missing control: ${label}`);
  return element;
}
async function click(label: string) {
  await probe!.measure(() =>
    button(label).dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
}

it("keeps tall-track controls inline and opens short-track actions without changing individual settings", async () => {
  const store = await mount();
  expect(
    document.querySelector('[data-track-id="tall"] [aria-label="Settings for Tall"]'),
  ).not.toBeNull();
  expect(
    document.querySelector('[data-track-id="short"] [aria-label="Settings for Short"]'),
  ).toBeNull();
  await click("Actions for track Short");
  expect(
    document.querySelector('[role="dialog"][aria-label="Actions for track Short"]'),
  ).not.toBeNull();
  await click("Move Short to top");
  expect(store.getState().order).toEqual(["short", "tall", "outside"]);
  await click("Actions for track Short");
  await click("Settings for Short");
  expect(
    document.querySelector<HTMLInputElement>('[aria-label="Track settings value"]')?.value,
  ).toBe("Kept");
  await click("Close settings");
  await click("Actions for track Short");
  await probe!.measure(() => store.getState().updateTrack("short", { base: { height: 100 } }));
  await vi.waitFor(() =>
    expect(
      document.querySelector('[role="dialog"][aria-label="Actions for track Short"]'),
    ).toBeNull(),
  );
  await probe!.measure(() => store.getState().updateTrack("short", { base: { height: 16 } }));
  expect(
    document.querySelector('[role="dialog"][aria-label="Actions for track Short"]'),
  ).toBeNull();
  await probe!.measure(() => store.getState().setPinnedTrackIds(["tall"]));
  await click("Actions for track Short");
  expect((button("Move Short to top") as HTMLButtonElement).disabled).toBe(true);
  expect((button("Move Short to bottom") as HTMLButtonElement).disabled).toBe(true);
});

it("opens three bracket actions and moves the entire set across standalone tracks", async () => {
  const store = await mount();
  await click("Actions for track set Signals");
  expect(
    document.querySelectorAll('[role="dialog"][aria-label="Actions for track set Signals"] button'),
  ).toHaveLength(3);
  expect((button("Move track set Signals up") as HTMLButtonElement).disabled).toBe(true);
  await click("Move track set Signals down");
  expect(store.getState().order).toEqual(["outside", "tall", "short"]);
  await click("Actions for track set Signals");
  await click("Move track set Signals up");
  expect(store.getState().order).toEqual(["tall", "short", "outside"]);
  await click("Actions for track set Signals");
  await click("Settings for track set Signals");
  expect(document.querySelector('input[aria-label="Show Tall"]')).not.toBeNull();
});

describe.each([
  { handleLabel: "Actions for track Short", x: 25 },
  { handleLabel: "Actions for track set Signals", x: 8 },
])("$handleLabel", ({ handleLabel, x }) => {
  it.each([
    ["stationary mouse click", 0, 0, true],
    ["click jitter", 3, 3, true],
    ["exact vertical threshold", 0, 5, true],
    ["mostly horizontal movement", 8, 3, false],
  ])("handles %s without previewing a move", async (_, dx, dy, opensActions) => {
    const store = await mount();
    const svg = document.querySelector('svg[aria-label="Genome browser"]')!;
    Object.assign(svg, {
      createSVGPoint: () => ({
        x: 0,
        y: 0,
        matrixTransform() {
          return { x: this.x, y: this.y };
        },
      }),
      getScreenCTM: () => ({ inverse: () => ({}) }),
    });
    const handle = button(handleLabel);
    const row = handle.closest("[data-track-id], [data-track-set-id]")!;
    const bar = handle.closest("foreignObject")!;
    const rowY = Number(row.getAttribute("transform")!.match(/translate\(0,([^)]+)\)/)![1]);
    const y = rowY + Number(bar.getAttribute("y")) + 8;
    const pointer = (type: string, x: number, y: number, target: EventTarget) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
      });
      Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
      target.dispatchEvent(event);
    };
    const before = store.getState();
    await probe!.measure(() => pointer("pointerdown", x, y, handle));
    await probe!.measure(() => pointer("pointermove", x + dx, y + dy, document));
    expect(document.querySelector("[data-track-drag-overlay]")).toBeNull();
    await probe!.measure(() => pointer("pointerup", x + dx, y + dy, document));
    const actions = document.querySelector(`[role="dialog"][aria-label="${handleLabel}"]`);
    expect(Boolean(actions)).toBe(opensActions);
    expect(store.getState()).toBe(before);
  });
});
