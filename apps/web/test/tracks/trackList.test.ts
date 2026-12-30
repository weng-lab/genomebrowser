import { getTrackBlocks } from "@weng-lab/genomebrowser";
import { expect, it, vi } from "vitest";
import { createStores } from "../../features/browser/assemblies";
import {
  createTrackSet,
  moveToTrackSet,
  newTrackSetTitle,
  removeTracks,
  restoreTracks,
  takeOutOfTrackSet,
} from "../../features/browser/manageTracks/trackList";

/** A session's track store with `ruler` (pinned), `genes`, `ccres`, then `genes2`, `genes3`. */
function trackStore() {
  const store = createStores("hg38")!.useTrackStore;
  const genes = store.getState().getTrack("genes")!;
  for (const id of ["genes2", "genes3"])
    store.getState().addTrack({ ...genes, base: { ...genes.base, id, title: id } });
  return store;
}

/** Each block of the browser's order: a track's ID, or a set's ID and its tracks. */
const layout = (store: ReturnType<typeof trackStore>) =>
  getTrackBlocks(store.getState()).map(({ id, trackSet, trackIds }) =>
    trackSet ? [id, ...trackIds] : id,
  );

it("names a new set for the first free number", () => {
  expect(newTrackSetTitle([])).toBe("Track set 1");
  expect(
    newTrackSetTitle([
      { id: "a", title: "Track set 2", trackIds: ["x"], visible: true },
      { id: "b", title: "Other", trackIds: ["y"], visible: true },
    ]),
  ).toBe("Track set 3");
});

it("groups tracks in a new set of two or more, and moves them into and out of sets", () => {
  const store = trackStore();
  expect(createTrackSet(store, "One", ["genes"])).toEqual({
    ok: false,
    error: "Choose at least 2 tracks for the set.",
  });
  expect(createTrackSet(store, "Genes", ["genes", "genes3"])).toEqual({ ok: true });
  const [set] = store.getState().trackSets;
  expect(set.title).toBe("Genes");
  expect(layout(store)).toEqual(["ruler", [set.id, "genes", "genes3"], "ccres", "genes2"]);

  expect(moveToTrackSet(store, "genes2", set.id)).toEqual({ ok: true });
  expect(layout(store)).toEqual(["ruler", [set.id, "genes", "genes3", "genes2"], "ccres"]);

  // A track taken out stands just after its set.
  expect(takeOutOfTrackSet(store, "genes")).toEqual({ ok: true });
  expect(layout(store)).toEqual(["ruler", [set.id, "genes3", "genes2"], "genes", "ccres"]);
  // A set left with one track ungroups.
  expect(takeOutOfTrackSet(store, "genes3")).toEqual({ ok: true });
  expect(store.getState().trackSets).toEqual([]);
});

it("puts a removed track back in its place, its set, and hidden", () => {
  const store = trackStore();
  createTrackSet(store, "Genes", ["genes", "genes2", "genes3"]);
  const [set] = store.getState().trackSets;
  store.getState().setTrackVisibility("genes2", false);
  const before = layout(store);

  const result = removeTracks(store, ["genes2"]);
  if (!result.ok) throw new Error(result.error);
  expect(layout(store)).toEqual(["ruler", [set.id, "genes", "genes3"], "ccres"]);

  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(layout(store)).toEqual(before);
  expect(store.getState().hiddenTrackIds).toEqual(["genes2"]);
});

it("brings back a set that removing its tracks took, or that shrank to one", () => {
  const store = trackStore();
  createTrackSet(store, "Pair", ["genes", "genes2"]);
  const [set] = store.getState().trackSets;
  store.getState().updateTrackSet(set.id, { visible: false });
  const before = layout(store);

  // Removing one of two ungroups the other; Undo groups them again.
  const one = removeTracks(store, ["genes"]);
  if (!one.ok) throw new Error(one.error);
  expect(store.getState().trackSets).toEqual([]);
  restoreTracks(store, one.removed);
  expect(layout(store)).toEqual(before);
  expect(store.getState().trackSets[0]).toMatchObject({ title: "Pair", visible: false });

  // Removing every track, and the set with them.
  const all = removeTracks(store, store.getState().order);
  if (!all.ok) throw new Error(all.error);
  expect(store.getState().tracks).toEqual([]);
  restoreTracks(store, all.removed);
  expect(layout(store)).toEqual(before);
  expect(store.getState().pinnedTrackIds).toEqual(["ruler"]);
});

it("leaves a track the session has again as it is", () => {
  const store = trackStore();
  const result = removeTracks(store, ["ccres"]);
  if (!result.ok) throw new Error(result.error);
  const ccres = result.removed.tracks[0];
  store.getState().addTrack(ccres);
  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(store.getState().order.filter((id) => id === "ccres")).toHaveLength(1);
});

it("brings a track back on its own when its old set would hold only it", () => {
  const store = trackStore();
  createTrackSet(store, "Pair", ["genes", "genes2"]);
  const result = removeTracks(store, ["genes"]);
  if (!result.ok) throw new Error(result.error);
  // The pair ungroups, and its other track joins another set before Undo.
  createTrackSet(store, "Other", ["genes2", "genes3"]);

  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(store.getState().trackSets.map(({ title, trackIds }) => [title, trackIds])).toEqual([
    ["Other", ["genes2", "genes3"]],
  ]);
  expect(store.getState().order).toContain("genes");
});

it("puts a track back in a pinned set, or one that keeps its tracks, as the set was", () => {
  const store = trackStore();
  createTrackSet(store, "Genes", ["genes", "genes2", "genes3"]);
  const [set] = store.getState().trackSets;
  store
    .getState()
    .setPinnedTrackIds([...store.getState().pinnedTrackIds, "genes", "genes2", "genes3"]);
  store.getState().updateTrackSet(set.id, { allowTrackTransfer: false });
  const before = layout(store);
  const pins = store.getState().pinnedTrackIds;

  const result = removeTracks(store, ["genes2"]);
  if (!result.ok) throw new Error(result.error);
  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(layout(store)).toEqual(before);
  expect(store.getState().pinnedTrackIds).toEqual(pins);
  expect(store.getState().trackSets[0].allowTrackTransfer).toBe(false);
});

it("puts a track back in a set unpinned since without pinning the set again", () => {
  const store = trackStore();
  createTrackSet(store, "Genes", ["genes", "genes2", "genes3"]);
  store.getState().setPinnedTrackIds(["ruler", "genes", "genes2", "genes3"]);
  const result = removeTracks(store, ["genes2"]);
  if (!result.ok) throw new Error(result.error);
  // Unpinning the set leaves the removed track's pin, which core keeps for it.
  store.getState().setPinnedTrackIds(["ruler", "genes2"]);

  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(store.getState().pinnedTrackIds).toEqual(["ruler"]);
  expect(store.getState().trackSets[0].trackIds).toContain("genes2");
});

it("leaves the visibility of tracks in a set that stays as it is by Undo", () => {
  const store = trackStore();
  createTrackSet(store, "Genes", ["genes", "genes2", "genes3"]);
  store.getState().setTrackVisibility("genes2", false);
  const result = removeTracks(store, ["genes"]);
  if (!result.ok) throw new Error(result.error);
  store.getState().setTrackVisibility("genes2", true);

  expect(restoreTracks(store, result.removed)).toEqual({ ok: true });
  expect(store.getState().hiddenTrackIds).toEqual([]);
});

it("says so when Undo brings tracks back but can't put one in its set", () => {
  const store = trackStore();
  createTrackSet(store, "Genes", ["genes", "genes2", "genes3"]);
  const result = removeTracks(store, ["genes2"]);
  if (!result.ok) throw new Error(result.error);
  vi.spyOn(store.getState(), "moveTrackItem").mockReturnValue({
    ok: false,
    code: "INTERACTION_BLOCKED",
    error: "No moving now.",
  });

  const restored = restoreTracks(store, result.removed);
  expect(restored).toEqual({
    ok: false,
    error: "The tracks are back, but not all where they were: No moving now.",
  });
  expect(store.getState().order).toContain("genes2");
});
