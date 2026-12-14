// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { renderWithProbe } from "@weng-lab/render-probe";
import type { Probe } from "@weng-lab/render-probe";
import {
  GenomeBrowser,
  createBrowserStore,
  createTrackStore,
  defineTrackModule,
} from "../../src/lib";
import type { TrackSetInput } from "../../src/lib";
import { chooseTrackSetAction } from "../trackSetActions";

/** A generated track set ID: random, so it is never one a removed set had. */
const generatedId = expect.stringMatching(/^track-set-[0-9a-f]{12}$/);

function GroupingSignal({ data }: { data: number }) {
  return <rect data-signal={data} width={30} height={20} />;
}
const fetch = vi.fn<(context: { track: { config: { value: number } } }) => Promise<number>>(
  async ({ track }) => track.config.value,
);
const module = defineTrackModule({
  type: "grouping",
  configSchema: z.object({ value: z.number() }),
  fetch,
  render: { full: GroupingSignal },
});
function createStore(trackSets: TrackSetInput[] = []) {
  return createTrackStore({
    modules: [module],
    tracks: ["pin", "one", "gap", "two", "last"].map((id, value) =>
      module.create({
        base: { id, title: id, height: 60 },
        config: { value },
        metadata: { dataset: id },
      }),
    ),
    pinnedTrackIds: ["pin"],
    trackSets,
  });
}
let probe: Probe | undefined;
afterEach(() => {
  probe?.unmount();
  probe = undefined;
  fetch.mockClear();
});

it("creates a pair at the target in one store update without replacing either track's settings", () => {
  const store = createStore();
  const originals = store.getState().tracks;
  const updates: ReturnType<typeof store.getState>[] = [];
  store.subscribe((state) => updates.push(state));
  expect(
    store.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" }),
  ).toEqual({ ok: true });
  const state = store.getState();
  expect(state.order).toEqual(["pin", "gap", "two", "one", "last"]);
  expect(state.trackSets).toEqual([
    { id: generatedId, title: "Track set 1", trackIds: ["two", "one"], visible: true },
  ]);
  expect(state.tracks).toEqual(
    state.order.map((id) => originals.find((track) => track.base.id === id)),
  );
  expect(updates).toHaveLength(1);
});

it("groups a member leaving another set and ungroups the source survivor atomically", () => {
  const store = createStore([
    { id: "old", title: "Old", trackIds: ["one", "gap"], visible: false },
  ]);
  expect(
    store.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" }),
  ).toEqual({ ok: true });
  expect(store.getState().trackSets).toEqual([
    { id: generatedId, title: "Track set 1", trackIds: ["two", "one"], visible: true },
  ]);
  expect(store.getState().hiddenTrackIds).toEqual([]);
  expect(store.getState().order).toEqual(["pin", "gap", "two", "one", "last"]);
});

it("joins the target's existing set instead of nesting or creating a second parent", () => {
  const store = createStore([{ id: "existing", title: "Existing", trackIds: ["two", "last"] }]);
  expect(
    store.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" }),
  ).toEqual({ ok: true });
  expect(store.getState().trackSets).toEqual([
    { id: "existing", title: "Existing", trackIds: ["two", "last", "one"], visible: true },
  ]);
});

it("rejects invalid pairs and pinned tracks without creating a partial parent", () => {
  const store = createStore();
  const before = store.getState();
  for (const [source, target] of [
    ["one", "one"],
    ["missing", "two"],
    ["one", "missing"],
    ["pin", "two"],
    ["one", "pin"],
  ]) {
    expect(
      store.getState().moveTrackItem({ kind: "track", id: source }, { groupWithTrackId: target })
        .ok,
    ).toBe(false);
    expect(store.getState()).toBe(before);
  }
  const locked = createStore([
    { id: "locked", title: "Locked", trackIds: ["one", "gap"], allowTrackTransfer: false },
  ]);
  const original = locked.getState();
  expect(
    locked.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" }),
  ).toMatchObject({ ok: false, code: "INTERACTION_BLOCKED" });
  expect(locked.getState()).toBe(original);
  expect(
    locked.getState().moveTrackItem({ kind: "set", id: "locked" }, { groupWithTrackId: "two" }),
  ).toMatchObject({ ok: false, code: "INVALID_TRACK_SET" });
});

it("never gives a new set the ID of a set removed before it", () => {
  const store = createStore();
  const group = () =>
    store.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" });
  expect(group()).toEqual({ ok: true });
  const [first] = store.getState().trackSets;
  expect(store.getState().ungroupTrackSet(first.id)).toEqual({ ok: true });
  expect(group()).toEqual({ ok: true });
  const [second] = store.getState().trackSets;
  // The title is numbered again from the sets that exist, so it can repeat.
  expect(second).toMatchObject({ id: generatedId, title: "Track set 1" });
  expect(second.id).not.toBe(first.id);
});

it("chooses a group ID distinct from existing track and track-set IDs", () => {
  const store = createStore([{ id: "track-set-2", title: "Existing", trackIds: ["last"] }]);
  store
    .getState()
    .addTrack(module.create({ base: { id: "track-set-1", title: "Other" }, config: { value: 8 } }));
  const ids = new Set([
    ...store.getState().order,
    ...store.getState().trackSets.map((trackSet) => trackSet.id),
  ]);
  expect(
    store.getState().moveTrackItem({ kind: "track", id: "one" }, { groupWithTrackId: "two" }),
  ).toEqual({ ok: true });
  const created = store.getState().trackSets.find((trackSet) => trackSet.trackIds.includes("one"))!;
  expect(created).toBeDefined();
  expect(ids.has(created.id)).toBe(false);
});

async function mount(trackSets: TrackSetInput[] = []) {
  const store = createStore(trackSets);
  const browser = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 10_000 } },
    region: { chromosome: "chr1", start: 1000, end: 2000 },
    trackWidth: 600,
  });
  probe = await renderWithProbe(
    <GenomeBrowser sizing="fixed" browserStore={browser} trackStore={store} />,
  );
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
  const bounds = (id: string) => {
    const row = document.querySelector(`[data-track-id="${id}"]`)!;
    const y = Number(row.getAttribute("transform")!.match(/translate\(0,([^)]+)\)/)![1]);
    return { y, height: Number(row.getAttribute("data-track-height")) };
  };
  const pointer = (type: string, y: number, target: EventTarget = document) => {
    const event = new MouseEvent(type, {
      clientX: 10,
      clientY: y,
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
    target.dispatchEvent(event);
  };
  return {
    store,
    bounds,
    pointer,
    start: (id: string) =>
      pointer(
        "pointerdown",
        bounds(id).y + 5,
        document.querySelector(`[data-track-drag-handle="${id}"]`)!,
      ),
  };
}

it("outlines a standalone pair without changing the store or repainting data, then creates the set on release", async () => {
  const { store, bounds, pointer, start } = await mount();
  const before = store.getState();
  await probe!.measure(() => start("one"));
  const center = bounds("two").y + bounds("two").height / 2;
  const preview = await probe!.measure(() => pointer("pointermove", center));
  expect(document.querySelector('[data-track-group-source="one"]')).not.toBeNull();
  expect(document.querySelector('[data-track-group-preview="two"]')).not.toBeNull();
  expect(store.getState()).toBe(before);
  expect(preview.pick("TrackRow", "TrackContent", "GroupingSignal")).toEqual({
    TrackRow: 0,
    TrackContent: 0,
    GroupingSignal: 0,
  });
  await probe!.measure(() => pointer("pointerup", center));
  expect(store.getState().trackSets[0].trackIds).toEqual(["two", "one"]);
  expect(store.getState().order).toEqual(["pin", "gap", "two", "one", "last"]);
  expect(fetch).toHaveBeenCalledTimes(5);
});

it.each([12, 120])(
  "switches from grouping to reordering at the edge of a %i-unit track",
  async (height) => {
    const { store, bounds, pointer, start } = await mount();
    await probe!.measure(() => store.getState().updateTrack("two", { base: { height } }));
    await probe!.measure(() => start("one"));
    const target = bounds("two");
    await probe!.measure(() => pointer("pointermove", target.y + target.height / 2));
    expect(document.querySelector('[data-track-group-preview="two"]')).not.toBeNull();
    await probe!.measure(() => pointer("pointermove", target.y + target.height - 1));
    expect(document.querySelector("[data-track-group-preview]")).toBeNull();
    expect(
      document.querySelector('[data-track-drop-preview][data-drop-kind="move"] line'),
    ).not.toBeNull();
    await probe!.measure(() => pointer("pointerup", target.y + target.height - 1));
    expect(store.getState().trackSets).toEqual([]);
    expect(store.getState().order).toEqual(["pin", "gap", "two", "one", "last"]);
  },
);

it.each(["escape", "pointercancel", "blur", "layout change"])(
  "cancels a grouping preview on %s",
  async (reason) => {
    const { store, bounds, pointer, start } = await mount();
    const order = store.getState().order;
    await probe!.measure(() => start("one"));
    const center = bounds("two").y + bounds("two").height / 2;
    await probe!.measure(() => pointer("pointermove", center));
    expect(document.querySelector("[data-track-group-preview]")).not.toBeNull();
    await probe!.measure(() => {
      if (reason === "escape") {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      } else if (reason === "blur") {
        window.dispatchEvent(new Event("blur"));
      } else if (reason === "layout change") {
        store.getState().updateTrack("gap", { base: { height: 100 } });
      } else {
        pointer("pointercancel", center);
      }
    });
    await probe!.measure(() => pointer("pointerup", center));
    expect(document.querySelector("[data-track-drop-preview]")).toBeNull();
    expect(store.getState().trackSets).toEqual([]);
    expect(store.getState().order).toEqual(order);
  },
);

it("does not offer grouping over a pinned track or outside a transfer-locked source", async () => {
  const { store, bounds, pointer, start } = await mount([
    { id: "locked", title: "Locked", trackIds: ["one", "gap"], allowTrackTransfer: false },
  ]);
  await probe!.measure(() => start("two"));
  const pin = bounds("pin");
  await probe!.measure(() => pointer("pointermove", pin.y + pin.height / 2));
  expect(document.querySelector("[data-track-group-preview]")).toBeNull();
  await probe!.measure(() => pointer("pointerup", pin.y + pin.height / 2));
  await probe!.measure(() => start("one"));
  const target = bounds("two");
  await probe!.measure(() => pointer("pointermove", target.y + target.height / 2));
  expect(document.querySelector("[data-track-drop-preview]")).toBeNull();
  await probe!.measure(() => pointer("pointerup", target.y + target.height / 2));
  expect(store.getState().trackSets).toHaveLength(1);
});

it("can drag a child above the first set and cancel that drag without closing settings", async () => {
  const { store, bounds, pointer, start } = await mount([
    { id: "first", title: "First", trackIds: ["one", "gap", "two"] },
  ]);
  await probe!.measure(() => {
    store.getState().setPinnedTrackIds([]);
    store.getState().reorderTracks(["one", "gap", "two", "pin", "last"]);
  });
  expect(bounds("one").y).toBe(0);
  await chooseTrackSetAction(probe!, "First", "Settings for track set First");
  const dialog = document.querySelector('[role="dialog"]')!;

  await probe!.measure(() => start("gap"));
  await probe!.measure(() => pointer("pointermove", -4));
  expect(document.querySelector("[data-track-drop-preview]")?.textContent).toBe(
    "Move out of track set",
  );
  await probe!.measure(() =>
    dialog.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    ),
  );
  expect(document.querySelector("[data-track-drop-preview]")).toBeNull();
  expect(document.querySelector('[role="dialog"]')).toBe(dialog);

  await probe!.measure(() => start("gap"));
  await probe!.measure(() => pointer("pointermove", -12));
  expect(document.querySelector("[data-track-drop-preview]")).toBeNull();
  await probe!.measure(() => pointer("pointermove", -4));
  await probe!.measure(() => pointer("pointerup", -4));
  expect(store.getState().order).toEqual(["gap", "one", "two", "pin", "last"]);
  expect(store.getState().trackSets[0].trackIds).toEqual(["one", "two"]);
});

it.each(["middle", "top edge", "bottom edge", "top boundary", "bottom boundary"])(
  "only reorders at the %s of the current set, even when transfers are locked",
  async (location) => {
    const { store, bounds, pointer, start } = await mount([
      { id: "existing", title: "Existing", trackIds: ["one", "gap"], allowTrackTransfer: false },
    ]);
    const original = store.getState();
    const top = location.startsWith("top");
    const source = top ? "gap" : "one";
    const target = bounds(top ? "one" : "gap");
    const offset = location.endsWith("boundary") ? 0 : 1;
    const y =
      location === "middle"
        ? target.y + target.height / 2
        : top
          ? target.y + offset
          : target.y + target.height - offset;
    await probe!.measure(() => start(source));
    await probe!.measure(() => pointer("pointermove", y));
    const preview = document.querySelector('[data-track-drop-preview][data-drop-set="existing"]');
    expect(preview).not.toBeNull();
    expect(preview?.textContent).toContain("Reorder within track set: Existing");
    expect(document.querySelector("[data-track-group-preview]")).toBeNull();
    expect(store.getState()).toBe(original);
    await probe!.measure(() => pointer("pointerup", y));
    expect(store.getState().order).toEqual(["pin", "gap", "one", "two", "last"]);
    expect(store.getState().trackSets).toBe(original.trackSets);
    expect(store.getState().trackSets[0].trackIds).toEqual(["one", "gap"]);
  },
);
