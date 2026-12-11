import { describe, expect, it } from "vitest";
import type { TrackCollection } from "@weng-lab/genomebrowser";
import { compileTrackCollections } from "../src/TrackSelect/collection/collectionCompilation";
import { buildSelectedTree } from "../src/TrackSelect/selectedTracksTree/buildSelectedTree";
import type { SelectedTreeNode } from "../src/TrackSelect/selectedTracksTree/buildSelectedTree";

function track(id: string, metadata: Record<string, unknown>): TrackCollection["tracks"][number] {
  return { type: "signal", base: { id, title: `Track ${id}` }, config: { url: id }, metadata };
}

const [collection] = compileTrackCollections([
  {
    version: 1,
    assembly: "hg38",
    id: "catalog",
    label: "Catalog",
    tracks: [
      track("one", { assay: "DNase", biosample: "heart" }),
      track("two", { biosample: "liver" }),
      track("three", { assay: "ATAC", biosample: "heart" }),
      track("four", { assay: "DNase", biosample: "liver" }),
      track("five", {}),
    ],
  },
]).records;

function outline(node: SelectedTreeNode): unknown {
  return node.children ? { [node.label]: node.children.map(outline) } : node.label;
}

describe("Selected tracks tree", () => {
  it("groups tracks by the grouping fields they have, as the grid does", () => {
    const tree = buildSelectedTree({
      collection,
      grouping: ["assay", "biosample"],
      selectedIds: new Set(collection.trackIds),
    });

    // Track two has no assay, so it's grouped by biosample alone. Track five has neither
    // field, so it isn't grouped, and ungrouped tracks come first.
    expect(tree && outline(tree)).toEqual({
      Catalog: [
        "Track five",
        { DNase: [{ heart: ["Track one"] }, { liver: ["Track four"] }] },
        { liver: ["Track two"] },
        { ATAC: [{ heart: ["Track three"] }] },
      ],
    });
    expect(tree?.trackIds).toEqual([
      "catalog::five",
      "catalog::one",
      "catalog::four",
      "catalog::two",
      "catalog::three",
    ]);
  });

  it("lists selected tracks by title in collection order without grouping", () => {
    const tree = buildSelectedTree({
      collection,
      grouping: [],
      selectedIds: new Set(["catalog::three", "catalog::one"]),
    });

    expect(tree && outline(tree)).toEqual({ Catalog: ["Track one", "Track three"] });
  });
});
