import type { TrackSet } from "@weng-lab/genomebrowser";
import { expect, it } from "vitest";
import {
  getTrackListDrop,
  getTrackStep,
  placeMessage,
  type ListBlock,
} from "../../features/browser/manageTracks/trackDrop";

const set = (id: string, trackIds: string[], extra: Partial<TrackSet> = {}): TrackSet => ({
  id,
  title: id,
  trackIds,
  visible: true,
  ...extra,
});

/**
 * A pinned ruler (0–40), `genes` (44–84), set `S` holding `a` and `b` (88–200, its header to
 * 128), then `ccres` (204–244), in pixels down the list.
 */
function layout(setExtra: Partial<TrackSet> = {}): ListBlock[] {
  return [
    {
      id: "ruler",
      title: "ruler",
      trackIds: ["ruler"],
      pinned: true,
      top: 0,
      bottom: 40,
      rows: [],
    },
    {
      id: "genes",
      title: "genes",
      trackIds: ["genes"],
      pinned: false,
      top: 44,
      bottom: 84,
      rows: [],
    },
    {
      id: "S",
      title: "S",
      trackSet: set("S", ["a", "b"], setExtra),
      trackIds: ["a", "b"],
      pinned: false,
      top: 88,
      bottom: 200,
      rows: [
        { id: "a", top: 132, bottom: 164 },
        { id: "b", top: 168, bottom: 196 },
      ],
    },
    {
      id: "ccres",
      title: "ccres",
      trackIds: ["ccres"],
      pinned: false,
      top: 204,
      bottom: 244,
      rows: [],
    },
  ];
}

const genes = { kind: "track", id: "genes" } as const;
const drop = (source: Parameters<typeof getTrackListDrop>[1], y: number, blocks = layout()) =>
  getTrackListDrop(blocks, source, y);

it("places a track between blocks, never above pinned ones", () => {
  expect(drop(genes, 20)).toBeNull();
  expect(drop(genes, 38)).toEqual({
    destination: { beforeTrackId: "genes" },
    label: "Move track here",
    marker: { kind: "line", y: 42, inset: false },
  });
  // The top band of an expanded set is beside it, not in it.
  expect(drop(genes, 90)?.destination).toEqual({ beforeTrackId: "a" });
  expect(drop(genes, 196)?.destination).toEqual({ beforeTrackId: "ccres" });
  expect(drop(genes, 300)).toEqual({
    destination: { beforeTrackId: undefined },
    label: "Move track here",
    marker: { kind: "line", y: 244, inset: false },
  });
});

it("moves a track into a set between its tracks, with an inset line", () => {
  expect(drop(genes, 140)).toEqual({
    destination: { trackSetId: "S", beforeTrackId: "a" },
    label: "Move to track set: S",
    marker: { kind: "line", y: 132, inset: true },
  });
  expect(drop(genes, 160)?.destination).toEqual({ trackSetId: "S", beforeTrackId: "b" });
  expect(drop(genes, 190)?.destination).toEqual({ trackSetId: "S", beforeTrackId: undefined });
});

it("groups a track with one on its own over its middle, and joins a collapsed set", () => {
  expect(drop(genes, 224)).toEqual({
    destination: { groupWithTrackId: "ccres" },
    label: "Create track set with ccres",
    marker: { kind: "box", top: 204, bottom: 244 },
  });
  const collapsed = layout().map((block) =>
    block.id === "S" ? { ...block, bottom: 128, rows: [] } : block,
  );
  expect(drop(genes, 108, collapsed)).toEqual({
    destination: { trackSetId: "S" },
    label: "Move to track set: S",
    marker: { kind: "box", top: 88, bottom: 128 },
  });
  // Its edges are still beside it.
  expect(drop(genes, 90, collapsed)?.destination).toEqual({ beforeTrackId: "a" });
});

it("reorders a track within its own set until it leaves past the set's edges", () => {
  const a = { kind: "track", id: "a" } as const;
  expect(drop(a, 90)).toMatchObject({
    destination: { trackSetId: "S", beforeTrackId: "a" },
    label: "Reorder within track set: S",
  });
  expect(drop(a, 50)).toMatchObject({
    destination: { beforeTrackId: "genes" },
    label: "Move out of track set",
  });
  expect(drop(a, 64)).toMatchObject({
    destination: { groupWithTrackId: "genes" },
    label: "Create track set with genes",
  });
  // A set that keeps its tracks reorders them but lets none leave or join.
  const locked = layout({ allowTrackTransfer: false });
  expect(drop(a, 50, locked)).toBeNull();
  expect(drop(a, 150, locked)?.destination).toEqual({ trackSetId: "S", beforeTrackId: "b" });
  expect(drop(genes, 150, locked)).toBeNull();
});

it("moves a set only between blocks, and never drags a pinned one", () => {
  const S = { kind: "set", id: "S" } as const;
  expect(drop(S, 50)).toEqual({
    destination: { beforeTrackId: "genes" },
    label: "Move track set here",
    marker: { kind: "line", y: 42, inset: false },
  });
  expect(drop(S, 10)).toBeNull();
  expect(drop(S, 224)?.destination).toEqual({ beforeTrackId: undefined });
  expect(drop({ kind: "track", id: "ruler" }, 100)).toBeNull();
});

it("steps a track or set one place from the keyboard, within its set or past a block", () => {
  const blocks = layout();
  expect(getTrackStep(blocks, genes, -1)).toBeUndefined();
  expect(getTrackStep(blocks, genes, 1)).toEqual({ beforeTrackId: "ccres" });
  expect(getTrackStep(blocks, { kind: "set", id: "S" }, -1)).toEqual({ beforeTrackId: "genes" });
  expect(getTrackStep(blocks, { kind: "set", id: "S" }, 1)).toEqual({ beforeTrackId: undefined });
  expect(getTrackStep(blocks, { kind: "track", id: "ccres" }, 1)).toBeUndefined();
  expect(getTrackStep(blocks, { kind: "track", id: "a" }, -1)).toBeUndefined();
  expect(getTrackStep(blocks, { kind: "track", id: "a" }, 1)).toEqual({
    trackSetId: "S",
    beforeTrackId: undefined,
  });
  expect(getTrackStep(blocks, { kind: "track", id: "b" }, -1)).toEqual({
    trackSetId: "S",
    beforeTrackId: "a",
  });
  expect(getTrackStep(blocks, { kind: "track", id: "ruler" }, 1)).toBeUndefined();
});

it("says where a moved track or set is", () => {
  const state = {
    order: ["ruler", "genes", "a", "b", "ccres"],
    trackSets: [set("S", ["a", "b"])],
    pinnedTrackIds: ["ruler"],
  };
  expect(placeMessage(state, genes, "Genes")).toBe("Moved Genes to place 2 of 4.");
  expect(placeMessage(state, { kind: "track", id: "b" }, "B")).toBe(
    "Moved B to place 2 of 2 in track set S.",
  );
  expect(placeMessage(state, { kind: "set", id: "S" }, "S")).toBe("Moved S to place 3 of 4.");
});
