import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createTrackStore, type AnyTrackInstance } from "../../src/lib";
import { getOrderedTracks, validateTrackIds } from "../../src/trackOrder";
import { defineTrackModule } from "../../src/modules/defineTrackModule";

const signalModule = defineTrackModule({
  type: "signal",
  defaults: { height: 80, color: "#2266aa" },
  configSchema: z.object({ url: z.string().min(1) }),
  fetch: async () => null,
  render: { full: () => null, dense: () => null },
});
const intervalModule = defineTrackModule({
  type: "interval",
  configSchema: z.object({ url: z.string().min(1) }),
  fetch: async () => null,
  render: { full: () => null },
});

describe("createTrackStore", () => {
  function signalTrack(id = "signal") {
    return signalModule.create({
      base: {
        id,
        title: "Signal",
      },
      config: { url: "YOUR_URL_HERE" },
    });
  }

  it("orders whole sets by first pin without changing the supplied tracks or pins", () => {
    const tracks = [signalTrack("a"), signalTrack("b"), signalTrack("c"), signalTrack("d")];
    const pins = ["missing", "d", "a", "d"];
    const sets = [{ id: "set", title: "Pair", trackIds: ["d", "b"], visible: true }];
    const result = getOrderedTracks(tracks, pins, sets);
    expect(result.order).toEqual(["b", "d", "a", "c"]);
    expect(result.tracks[0]).toBe(tracks[1]);
    expect(result.tracks[1]).toBe(tracks[3]);
    expect(tracks.map((track) => track.base.id)).toEqual(["a", "b", "c", "d"]);
    expect(pins).toEqual(["missing", "d", "a", "d"]);
  });

  it("rejects duplicate IDs before one track can replace another in the order", () => {
    const tracks = [signalTrack("a"), signalTrack("a")];
    expect(validateTrackIds(tracks)).toMatchObject({ ok: false, code: "DUPLICATE_TRACK_ID" });
    expect(() => getOrderedTracks(tracks, [], [])).toThrow("Duplicate track id: a");
  });

  it("codes every expected rejection and leaves the entire store and subscribers unchanged", () => {
    const store = createTrackStore({ modules: [signalModule], tracks: [signalTrack()] });
    const state = store.getState();
    const notify = vi.fn();
    store.subscribe(notify);
    const invalid = { ...signalTrack("bad"), config: { url: "" } };
    const cases = [
      [() => state.addTrack(signalTrack()), "DUPLICATE_TRACK_ID"],
      [() => state.addTrack({ ...signalTrack(), type: "unknown" }), "UNKNOWN_TRACK_MODULE"],
      [() => state.addTrack(invalid), "INVALID_TRACK"],
      [() => state.setTracks([signalTrack("new"), invalid]), "INVALID_TRACK"],
      [() => state.setTracks([signalTrack(), signalTrack()]), "DUPLICATE_TRACK_ID"],
      [() => state.removeTrack("missing"), "TRACK_NOT_FOUND"],
      [() => state.updateTrack("missing", {}), "TRACK_NOT_FOUND"],
      [() => state.updateTrack("signal", { config: { tooltip: () => null } }), "INVALID_TRACK"],
      [
        () => state.updateTrack("signal", { interaction: { onClick: "bad" as never } }),
        "INVALID_TRACK",
      ],
      [() => state.updateTrack("signal", { base: { height: -1 } }), "INVALID_TRACK"],
      [
        () => state.updateTrack("signal", { metadata: { Cells: ["K562"] } as never }),
        "INVALID_TRACK",
      ],
      [() => state.reorderTracks([]), "INVALID_TRACK_ORDER"],
      [() => state.applyTrackChanges({ remove: ["signal"], add: [invalid] }), "INVALID_TRACK"],
      [() => state.applyTrackChanges({ remove: ["signal", "missing"] }), "TRACK_NOT_FOUND"],
      [() => state.applyTrackChanges({ add: [signalTrack()] }), "DUPLICATE_TRACK_ID"],
    ] as const;
    for (const [mutate, code] of cases) {
      expect(mutate()).toEqual({ ok: false, code, error: expect.any(String) });
      expect(store.getState()).toBe(state);
    }
    expect(notify).not.toHaveBeenCalled();
  });

  it("propagates unexpected validator exceptions without committing a partial batch", () => {
    const bug = new Error("validator bug");
    const module = { ...signalModule, validate: vi.fn(signalModule.validate) };
    const store = createTrackStore({ modules: [module], tracks: [signalTrack()] });
    const before = store.getState();
    module.validate.mockImplementationOnce(signalModule.validate).mockImplementationOnce(() => {
      throw bug;
    });
    expect(() => before.setTracks([signalTrack("a"), signalTrack("b")])).toThrow(bug);
    expect(store.getState()).toBe(before);
  });

  it("validates additions before checking missing removals or duplicate IDs", () => {
    const store = createTrackStore({ modules: [signalModule], tracks: [signalTrack()] });
    const state = store.getState();
    const invalid = { ...signalTrack(), config: { url: "" } };

    expect(state.addTrack(invalid)).toMatchObject({ ok: false, code: "INVALID_TRACK" });
    expect(state.setTracks([signalTrack(), signalTrack(), invalid])).toMatchObject({
      ok: false,
      code: "INVALID_TRACK",
    });
    expect(state.applyTrackChanges({ add: [invalid], remove: ["missing"] })).toMatchObject({
      ok: false,
      code: "INVALID_TRACK",
    });
    expect(state.applyTrackChanges({ add: [signalTrack()], remove: ["missing"] })).toMatchObject({
      ok: false,
      code: "TRACK_NOT_FOUND",
    });
    expect(store.getState()).toBe(state);
  });

  it("preserves retained tracks and commits each membership change once", () => {
    const store = createTrackStore({
      modules: [signalModule],
      tracks: [signalTrack("retained"), signalTrack("replaced")],
      pinnedTrackIds: ["reserved"],
    });
    const retained = store.getState().getTrack("retained");
    const replacement = { ...signalTrack("replaced"), config: { url: "updated.bw" } };
    const subscriber = vi.fn();
    store.subscribe(subscriber);

    expect(store.getState().addTrack(signalTrack("added"))).toEqual({ ok: true });
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(store.getState().getTrack("retained")).toBe(retained);

    expect(
      store.getState().applyTrackChanges({
        remove: ["replaced"],
        add: [replacement, signalTrack("reserved")],
      }),
    ).toEqual({ ok: true });
    expect(subscriber).toHaveBeenCalledTimes(2);
    expect(store.getState().getTrack("replaced")).toEqual(replacement);
    expect(store.getState().getTrack("retained")).toBe(retained);
    expect(store.getState().order).toEqual(["reserved", "retained", "added", "replaced"]);
  });

  it.each([
    [undefined, ["pin", "a", "b", "added"]],
    [0, ["pin", "added", "a", "b"]],
    [-1, ["pin", "a", "added", "b"]],
    [-100, ["pin", "added", "a", "b"]],
    [100, ["pin", "a", "b", "added"]],
  ])("applies insertion index %s before pin ordering", (index, order) => {
    const store = createTrackStore({
      modules: [signalModule],
      tracks: ["pin", "a", "b"].map(signalTrack),
      pinnedTrackIds: ["pin"],
    });

    expect(store.getState().addTrack(signalTrack("added"), index)).toEqual({ ok: true });
    expect(store.getState().order).toEqual(order);
    expect(store.getState().tracks.map((track) => track.base.id)).toEqual(order);
  });

  it("pins tracks from any module in configured order and snapshots duplicate IDs", () => {
    const ids = ["interval", "b", "interval"];
    const store = createTrackStore({
      modules: [signalModule, intervalModule],
      tracks: [
        signalTrack("a"),
        signalTrack("b"),
        intervalModule.create({
          base: {
            id: "interval",
            title: "Intervals",
          },
          config: { url: "YOUR_URL_HERE" },
        }),
      ],
      pinnedTrackIds: ids,
    });
    ids.reverse();
    expect(store.getState().pinnedTrackIds).toEqual(["interval", "b"]);
    expect(store.getState().order).toEqual(["interval", "b", "a"]);
    expect(store.getState().tracks.map((track) => track.base.id)).toEqual(store.getState().order);
  });

  it("reserves missing pins and maintains their order through every membership mutation", () => {
    const store = createTrackStore({
      modules: [signalModule],
      tracks: [signalTrack("a")],
      pinnedTrackIds: ["first", "second"],
    });
    store.getState().addTrack(signalTrack("second"));
    store.getState().addTrack(signalTrack("first"));
    store.getState().addTrack(signalTrack("b"), 0);
    expect(store.getState().order).toEqual(["first", "second", "b", "a"]);

    store.getState().removeTrack("first");
    expect(store.getState().order).toEqual(["second", "b", "a"]);
    expect(store.getState().pinnedTrackIds).toEqual(["first", "second"]);
    store.getState().applyTrackChanges({
      remove: ["second"],
      add: [signalTrack("first"), signalTrack("second")],
    });
    expect(store.getState().order).toEqual(["first", "second", "b", "a"]);
    store.getState().setTracks([signalTrack("a"), signalTrack("second"), signalTrack("first")]);
    expect(store.getState().order).toEqual(["first", "second", "a"]);
    store.getState().updateTrack("first", { base: { height: 120 } });
    expect(store.getState().order).toEqual(["first", "second", "a"]);
    expect(store.getState().tracks.map((track) => track.base.id)).toEqual(store.getState().order);
  });

  it("normalizes requested reorders around pins and rejects invalid orders atomically", () => {
    const store = createTrackStore({
      modules: [signalModule],
      tracks: ["a", "b", "c", "d"].map(signalTrack),
      pinnedTrackIds: ["b", "a"],
    });
    expect(store.getState().reorderTracks(["d", "a", "c", "b"])).toEqual({ ok: true });
    expect(store.getState().order).toEqual(["b", "a", "d", "c"]);
    const accepted = store.getState();
    expect(store.getState().reorderTracks(["d", "a", "b", "b"]).ok).toBe(false);
    expect(store.getState()).toBe(accepted);
  });

  it("changes and clears pins atomically without restoring an old unpinned order", () => {
    const store = createTrackStore({
      modules: [signalModule],
      tracks: ["a", "b", "c"].map(signalTrack),
    });
    const subscriber = vi.fn();
    store.subscribe(subscriber);
    const ids = ["c", "b", "c"];
    expect(store.getState().setPinnedTrackIds(ids)).toEqual({ ok: true });
    ids.push("a");
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(store.getState().pinnedTrackIds).toEqual(["c", "b"]);
    expect(store.getState().order).toEqual(["c", "b", "a"]);
    store.getState().setPinnedTrackIds(["b"]);
    expect(store.getState().order).toEqual(["b", "c", "a"]);
    store.getState().setPinnedTrackIds([]);
    expect(store.getState().order).toEqual(["b", "c", "a"]);
    store.getState().reorderTracks(["a", "b", "c"]);
    expect(store.getState().order).toEqual(["a", "b", "c"]);
    expect(createTrackStore({ modules: [signalModule] }).getState().pinnedTrackIds).toEqual([]);
  });

  it.each<{ tracks: AnyTrackInstance[]; error: RegExp }>([
    { tracks: [{ ...signalTrack(), config: {} }], error: /signal instance is invalid/ },
    { tracks: [{ ...signalTrack(), type: "unknown" }], error: /No track module registered/ },
    { tracks: [signalTrack(), signalTrack()], error: /Duplicate track id/ },
  ])("rejects invalid initial tracks ($error)", ({ tracks, error }) => {
    expect(() => createTrackStore({ modules: [signalModule], tracks })).toThrow(error);
  });

  it("preserves interaction callbacks on initial tracks, added tracks, and updates", () => {
    const onClick = () => undefined;
    const onHover = () => undefined;
    const onLeave = () => undefined;
    const nextClick = () => undefined;
    const initial = signalModule.create(
      {
        base: {
          id: "signal",
          title: "Signal",
        },
        config: { url: "YOUR_URL_HERE" },
      },
      { onClick, onHover, onLeave },
    );
    const store = createTrackStore({ modules: [signalModule], tracks: [initial] });

    expect(store.getState().getTrack("signal")).toMatchObject({
      interaction: {
        onClick,
        onHover,
        onLeave,
      },
    });

    const added = signalModule.create(
      {
        base: {
          id: "added",
          title: "Added",
        },
        config: { url: "YOUR_URL_HERE" },
      },
      { onClick: nextClick },
    );
    store.getState().addTrack(added);
    expect(store.getState().getTrack("added")).toMatchObject({
      interaction: { onClick: nextClick },
    });

    expect(
      store
        .getState()
        .updateTrack("signal", { interaction: { onClick: nextClick, onHover: undefined } }),
    ).toEqual({ ok: true });
    expect(store.getState().getTrack("signal")).toMatchObject({
      interaction: {
        onClick: nextClick,
        onLeave,
      },
    });
    expect(store.getState().getTrack("signal")?.interaction?.onHover).toBeUndefined();
  });

  it("validates base, config, and interaction patches atomically while preserving identity", () => {
    const onHover = () => undefined;
    const nextClick = () => undefined;
    const configuredTrack = signalModule.create(
      {
        base: {
          id: "signal",
          title: "Signal",
        },
        config: { url: "YOUR_URL_HERE" },
      },
      { onHover },
    );
    const unchangedTrack = signalTrack("unchanged");
    const store = createTrackStore({
      modules: [signalModule],
      tracks: [configuredTrack, unchangedTrack],
    });
    const subscriber = vi.fn();
    const unsubscribe = store.subscribe(subscriber);
    const initialOrder = store.getState().order;
    const initialUnchangedTrack = store.getState().getTrack("unchanged");

    expect(
      store.getState().updateTrack("signal", {
        type: "ignored",
        base: { id: "ignored", height: 120 },
        config: { url: "YOUR_OTHER_URL_HERE" },
        interaction: { onClick: nextClick },
      } as never),
    ).toEqual({ ok: true });
    expect(subscriber).toHaveBeenCalledTimes(1);
    expect(store.getState().getTrack("signal")).toMatchObject({
      type: "signal",
      base: { id: "signal", height: 120 },
      config: { url: "YOUR_OTHER_URL_HERE" },
      interaction: { onClick: nextClick, onHover },
    });
    expect(store.getState().getTrack("ignored")).toBeUndefined();
    expect(store.getState().getTrack("unchanged")).toBe(initialUnchangedTrack);
    expect(store.getState().order).toBe(initialOrder);

    const accepted = store.getState().getTrack("signal");
    expect(
      store.getState().updateTrack("signal", {
        base: { height: 140 },
        config: { url: "" },
      }),
    ).toMatchObject({
      ok: false,
      error: expect.stringMatching(/signal instance is invalid/),
    });
    expect(store.getState().getTrack("signal")).toBe(accepted);
    expect(store.getState().getTrack("signal")).toMatchObject({
      base: { height: 120 },
      config: { url: "YOUR_OTHER_URL_HERE" },
    });
    expect(subscriber).toHaveBeenCalledTimes(1);

    unsubscribe();
  });

  it("adds tracks and their set in a single notification and rejects invalid membership", () => {
    const existing = signalTrack("existing");
    const added = signalTrack("new");
    const store = createTrackStore({ modules: [signalModule], tracks: [existing] });
    const notify = vi.fn<() => void>();
    store.subscribe(notify);

    expect(
      store.getState().applyTrackChanges({
        add: [added],
        addTrackSets: [{ id: "pair", title: "Pair", trackIds: ["existing", "missing"] }],
      }),
    ).toMatchObject({ ok: false, code: "TRACK_NOT_FOUND" });
    expect(store.getState().tracks).toEqual([existing]);
    expect(store.getState().trackSets).toEqual([]);
    expect(notify).not.toHaveBeenCalled();

    expect(
      store.getState().applyTrackChanges({
        add: [added],
        addTrackSets: [{ id: "pair", title: "Pair", trackIds: ["existing", "new"] }],
      }),
    ).toEqual({ ok: true });
    expect(store.getState().tracks).toEqual([existing, added]);
    expect(store.getState().trackSets).toEqual([
      { id: "pair", title: "Pair", trackIds: ["existing", "new"], visible: true },
    ]);
    expect(notify).toHaveBeenCalledOnce();
  });

  it("replaces metadata on update and keeps it through other changes", () => {
    const tagged = signalModule.create({
      base: { id: "signal", title: "Signal" },
      config: { url: "YOUR_URL_HERE" },
      metadata: { Assay: "ChIP-seq", Interesting: true },
    });
    const store = createTrackStore({ modules: [signalModule], tracks: [] });
    expect(store.getState().applyTrackChanges({ add: [tagged] })).toEqual({ ok: true });

    const cases = [
      [{ base: { height: 120 }, config: { url: "YOUR_OTHER_URL_HERE" } }, tagged.metadata],
      [{ metadata: { Assay: "ChIP-seq" } }, { Assay: "ChIP-seq" }],
      [{ metadata: {} }, {}],
    ] as const;
    for (const [update, metadata] of cases) {
      expect(store.getState().updateTrack("signal", update)).toEqual({ ok: true });
      expect(store.getState().getTrack("signal")?.metadata).toEqual(metadata);
    }
  });
});
