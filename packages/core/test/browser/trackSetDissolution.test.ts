import { expect, it } from "vitest";
import { z } from "zod";
import { createTrackStore, defineTrackModule, type TrackSetInput } from "../../src/lib";

const module = defineTrackModule({
  type: "dissolution",
  configSchema: z.object({ value: z.number() }),
  fetch: async () => null,
  render: { full: () => null },
});

function createStore(
  options: {
    trackSets?: TrackSetInput[];
    pinnedTrackIds?: string[];
    hiddenTrackIds?: string[];
  } = {},
) {
  return createTrackStore({
    modules: [module],
    tracks: ["pin", "a", "b", "outside", "c", "last"].map((id, value) =>
      module.create({ base: { id, title: id }, config: { value }, metadata: { source: id } }),
    ),
    pinnedTrackIds: ["pin"],
    trackSets: [
      { id: "group", title: "Signals", trackIds: ["a", "b"] },
      { id: "other", title: "Other", trackIds: ["c"] },
    ],
    ...options,
  });
}

it("dissolves a reduced set in the same update as an outward move, preserving placement and track settings", () => {
  const store = createStore({ hiddenTrackIds: ["b"] });
  const survivor = store.getState().getTrack("b");
  const updates: ReturnType<typeof store.getState>[] = [];
  store.subscribe((state) => updates.push(state));
  expect(
    store.getState().moveTrackItem({ kind: "track", id: "a" }, { beforeTrackId: "last" }),
  ).toEqual({ ok: true });
  const state = store.getState();
  expect(state.order).toEqual(["pin", "b", "outside", "c", "a", "last"]);
  expect(state.trackSets).toEqual([
    { id: "other", title: "Other", trackIds: ["c"], visible: true },
  ]);
  expect(state.getTrack("b")).toEqual(survivor);
  expect(state.hiddenTrackIds).toEqual(["b"]);
  expect(state.pinnedTrackIds).toEqual(["pin"]);
  expect(updates).toHaveLength(1);
  expect(updates[0].trackSets).toEqual(state.trackSets);
});

it("dissolves the source when transferring a member to another set", () => {
  const store = createStore();
  expect(
    store
      .getState()
      .moveTrackItem({ kind: "track", id: "a" }, { trackSetId: "other", beforeTrackId: "c" }),
  ).toEqual({ ok: true });
  expect(store.getState().order).toEqual(["pin", "b", "outside", "a", "c", "last"]);
  expect(store.getState().trackSets).toEqual([
    { id: "other", title: "Other", trackIds: ["c", "a"], visible: true },
  ]);
});

it("keeps two-member sets intact for internal reordering and rejected transfers", () => {
  const store = createStore();
  store.getState().updateTrackSet("group", { allowTrackTransfer: false });
  expect(
    store
      .getState()
      .moveTrackItem({ kind: "track", id: "b" }, { trackSetId: "group", beforeTrackId: "a" }),
  ).toEqual({ ok: true });
  expect(store.getState().order).toEqual(["pin", "b", "a", "outside", "c", "last"]);
  const before = store.getState();
  expect(store.getState().moveTrackItem({ kind: "track", id: "a" }, {})).toMatchObject({
    ok: false,
    code: "INTERACTION_BLOCKED",
  });
  expect(store.getState()).toBe(before);
  expect(store.getState().trackSets[0].trackIds).toEqual(["a", "b"]);
});

it("keeps the remaining track hidden when its parent was hidden", () => {
  const store = createStore({
    trackSets: [{ id: "group", title: "Signals", trackIds: ["a", "b"], visible: false }],
  });
  expect(store.getState().moveTrackItem({ kind: "track", id: "a" }, {})).toEqual({ ok: true });
  expect(store.getState().trackSets).toEqual([]);
  expect(store.getState().hiddenTrackIds).toEqual(["b"]);
  expect(store.getState().order).toEqual(["pin", "b", "outside", "c", "last", "a"]);
});

it.each([
  ["a", "outside", "pin"],
  ["a", "outside", "b", "pin"],
  ["b", "outside", "a", "pin"],
])(
  "preserves the survivor's pin priority when deleting a pinned member (%j)",
  (...pinnedTrackIds) => {
    const store = createStore({ pinnedTrackIds });
    expect(store.getState().order).toEqual(["a", "b", "outside", "pin", "c", "last"]);
    expect(store.getState().removeTrack("a")).toEqual({ ok: true });
    expect(store.getState().order).toEqual(["b", "outside", "pin", "c", "last"]);
    expect(store.getState().trackSets.map((trackSet) => trackSet.id)).toEqual(["other"]);
    expect(store.getState().pinnedTrackIds).toContain("b");
    expect(store.getState().pinnedTrackIds).toContain("a");
  },
);

it.each(["removeTrack", "setTracks", "applyTrackChanges"] as const)(
  "dissolves sets reduced by %s",
  (action) => {
    const store = createStore();
    const original = store.getState().getTrack("b");
    const result =
      action === "setTracks"
        ? store
            .getState()
            .setTracks(store.getState().tracks.filter((track) => track.base.id !== "a"))
        : action === "applyTrackChanges"
          ? store.getState().applyTrackChanges({ remove: ["a"] })
          : store.getState().removeTrack("a");
    expect(result).toEqual({ ok: true });
    expect(store.getState().trackSets.map((trackSet) => trackSet.id)).toEqual(["other"]);
    expect(store.getState().order).toEqual(["pin", "b", "outside", "c", "last"]);
    expect(store.getState().getTrack("b")).toEqual(original);
  },
);

it("handles batch removal down to one hidden track atomically", () => {
  const store = createStore({
    trackSets: [
      {
        id: "group",
        title: "Signals",
        trackIds: ["a", "b", "c"],
        visible: false,
        allowTrackTransfer: false,
      },
    ],
  });
  const updates: ReturnType<typeof store.getState>[] = [];
  store.subscribe((state) => updates.push(state));
  expect(store.getState().applyTrackChanges({ remove: ["a", "b"] })).toEqual({ ok: true });
  expect(store.getState().trackSets).toEqual([]);
  expect(store.getState().order).toEqual(["pin", "c", "outside", "last"]);
  expect(store.getState().hiddenTrackIds).toEqual(["c"]);
  expect(updates).toHaveLength(1);
});
