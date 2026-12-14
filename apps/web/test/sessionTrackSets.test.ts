import { expect, it } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { sessionSnapshotSchema } from "../features/sessions/snapshot";
import { applyRemoteSnapshot, restore, snapshot } from "../features/sessions/storeSnapshot";

it("round-trips track sets alongside metadata and saved-region groups, clearing older-session state", () => {
  const stores = createStores("hg38")!;
  const legacy = snapshot(stores);
  stores.useTrackStore
    .getState()
    .createTrackSet({ id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"] });
  stores.useTrackStore.getState().setTrackVisibility("ccres", false);
  stores.useTrackStore
    .getState()
    .updateTrackSet("annotations", { visible: false, allowTrackTransfer: false });
  stores.useTrackStore.getState().updateTrack("genes", {
    metadata: { Source: "GENCODE", Selected: false, Priority: 2, Note: null },
  });
  stores.useBrowserStore.getState().addHighlight({
    id: "promoter",
    name: "Promoter",
    region: { chromosome: "chr12", start: 53_372_922, end: 53_373_922 },
    color: "#123456",
    hidden: true,
  });
  stores.useRegionGroupStore
    .getState()
    .createGroup({ name: "Saved regions", color: "#123456" }, ["promoter"]);
  const saved = snapshot(stores);
  expect(saved).toMatchObject({
    trackSets: [
      {
        id: "annotations",
        title: "Annotations",
        trackIds: ["genes", "ccres"],
        visible: false,
        allowTrackTransfer: false,
      },
    ],
    hiddenTrackIds: ["ccres"],
    tracks: expect.arrayContaining([
      expect.objectContaining({
        base: expect.objectContaining({ id: "genes" }),
        metadata: { Source: "GENCODE", Selected: false, Priority: 2, Note: null },
      }),
    ]),
    browser: {
      highlights: [expect.objectContaining({ id: "promoter", name: "Promoter", hidden: true })],
    },
    regionGroups: [expect.objectContaining({ name: "Saved regions", regionIds: ["promoter"] })],
  });
  const restored = createStores("hg38")!;
  restore(restored, sessionSnapshotSchema.parse(JSON.parse(JSON.stringify(saved))));
  expect(snapshot(restored)).toEqual(saved);
  expect(
    restored.useTrackStore.getState().moveTrackItem({ kind: "track", id: "genes" }, {}),
  ).toMatchObject({ ok: false, code: "INTERACTION_BLOCKED" });
  restore(restored, legacy);
  expect(restored.useTrackStore.getState().trackSets).toEqual([]);
  expect(restored.useTrackStore.getState().hiddenTrackIds).toEqual([]);
  expect(restored.useRegionGroupStore.getState().groups).toEqual([]);
  expect(snapshot(restored)).toEqual(legacy);
});

it("rejects invalid saved group membership before altering live browser stores", () => {
  const stores = createStores("hg38")!;
  const original = snapshot(stores);
  const group = { id: "annotations", title: "Annotations", trackIds: ["genes"], visible: true };
  expect(sessionSnapshotSchema.safeParse({ ...original, trackSets: [group] }).success).toBe(true);
  for (const trackSets of [
    [{ ...group, trackIds: ["missing"] }],
    [{ ...group, id: "genes" }],
    [{ ...group, trackIds: ["genes", "genes"] }],
    [group, { ...group, id: "other" }],
    [group, { ...group, trackIds: ["ccres"] }],
  ]) {
    expect(sessionSnapshotSchema.safeParse({ ...original, trackSets }).success).toBe(false);
  }
  expect(
    sessionSnapshotSchema.safeParse({ ...original, hiddenTrackIds: ["missing"] }).success,
  ).toBe(false);
  const bad = {
    ...original,
    browser: { ...original.browser, region: { chromosome: "chr1", start: 1, end: 100 } },
    trackSets: [{ ...group, trackIds: ["missing"] }],
  };
  expect(() => restore(stores, bad)).toThrow(
    "Each track set member must be an existing track belonging to only one track set",
  );
  expect(snapshot(stores)).toEqual(original);
});

it("restores saved content while keeping the app's compact control column", () => {
  const stores = createStores("hg38")!;
  const marginWidth = stores.useBrowserStore.getState().marginWidth;
  const saved = snapshot(stores);
  saved.browser.marginWidth = 130;
  saved.browser.region = { chromosome: "chr17", start: 43_000_000, end: 43_100_000 };
  restore(stores, saved);
  expect(snapshot(stores)).toEqual({
    ...saved,
    browser: { ...saved.browser, marginWidth },
  });
});

it("restores the survivor as a visible standalone track after automatic ungrouping", () => {
  const stores = createStores("hg38")!;
  stores.useTrackStore.getState().createTrackSet({
    id: "annotations",
    title: "Annotations",
    trackIds: ["genes", "ccres"],
    visible: false,
  });
  const remaining = stores.useTrackStore.getState().getTrack("ccres");
  expect(stores.useTrackStore.getState().moveTrackItem({ kind: "track", id: "genes" }, {})).toEqual(
    { ok: true },
  );
  const saved = snapshot(stores);
  expect(saved.trackSets).toBeUndefined();
  expect(saved.hiddenTrackIds).toBeUndefined();
  const restored = createStores("hg38")!;
  restore(restored, sessionSnapshotSchema.parse(JSON.parse(JSON.stringify(saved))));
  expect(snapshot(restored)).toEqual(saved);
  expect(restored.useTrackStore.getState().getTrack("ccres")).toEqual(remaining);
  expect(restored.useTrackStore.getState().hiddenTrackIds).toEqual([]);
});

it("round-trips a track set created by grouping two existing tracks", () => {
  const stores = createStores("hg38")!;
  expect(
    stores.useTrackStore
      .getState()
      .moveTrackItem({ kind: "track", id: "genes" }, { groupWithTrackId: "ccres" }),
  ).toEqual({ ok: true });
  const saved = snapshot(stores);
  expect(saved.trackSets).toEqual([
    {
      id: expect.stringMatching(/^track-set-[0-9a-f]{12}$/),
      title: "Track set 1",
      trackIds: ["ccres", "genes"],
      visible: true,
    },
  ]);
  const restored = createStores("hg38")!;
  restore(restored, sessionSnapshotSchema.parse(JSON.parse(JSON.stringify(saved))));
  expect(snapshot(restored)).toEqual(saved);
});

it("rejects duplicate track IDs before changing any live store", () => {
  const stores = createStores("hg38")!;
  const original = snapshot(stores);
  const genes = original.tracks[1];
  const tracks = [...original.tracks, { ...genes, base: { ...genes.base, title: "Second copy" } }];
  const incoming = {
    ...original,
    browser: { ...original.browser, fontSize: original.browser.fontSize + 1 },
    tracks,
  };

  expect(() => restore(stores, incoming)).toThrow(/Duplicate track id: genes/);
  expect(() => applyRemoteSnapshot(stores, incoming)).toThrow(/Duplicate track id: genes/);
  expect(snapshot(stores)).toEqual(original);
});

it("applies the same pin order as restore and keeps unchanged track objects", () => {
  const live = createStores("hg38")!;
  const initial = createStores("hg38")!;
  const before = live.useTrackStore.getState();
  const saved = snapshot(live);
  saved.pinnedTrackIds = ["missing", "ccres", "ruler", "ccres"];
  saved.trackSets = [
    { id: "annotations", title: "Annotations", trackIds: ["ccres", "genes"], visible: true },
  ];

  restore(initial, saved);
  applyRemoteSnapshot(live, saved);
  const after = live.useTrackStore.getState();
  expect(after.order).toEqual(["genes", "ccres", "ruler"]);
  expect(after.pinnedTrackIds).toEqual(["missing", "ccres", "ruler"]);
  expect(snapshot(live)).toEqual(snapshot(initial));
  for (const track of after.tracks) {
    expect(track).toBe(before.tracks.find((item) => item.base.id === track.base.id));
  }
});
