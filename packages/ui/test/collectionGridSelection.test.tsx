// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compileTrackCollections } from "../src/TrackSelect/collection/collectionCompilation";
import { CollectionGrid } from "../src/TrackSelect/collection/collectionGrid";
import { buildSelectedTree } from "../src/TrackSelect/selectedTracksTree/buildSelectedTree";
import type { TrackCollection } from "@weng-lab/genomebrowser";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const collection = {
  version: 1,
  assembly: "hg38",
  id: "catalog",
  label: "Collection",
  grouping: ["category", "subgroup"],
  tracks: [
    {
      base: {
        id: "one",
        title: "Track one",
      },
      type: "signal",
      config: { url: "one" },
      metadata: { category: "Group A", subgroup: "Nested A" },
    },
    {
      base: {
        id: "two",
        title: "Track two",
      },
      type: "signal",
      config: { url: "two" },
      metadata: { category: "Group A", subgroup: "Nested A" },
    },
    {
      base: {
        id: "three",
        title: "Track three",
      },
      type: "signal",
      config: { url: "three" },
      metadata: { category: "Group B", subgroup: "Nested B" },
    },
  ],
} satisfies TrackCollection;

const collectionRecord = compileTrackCollections([collection]).records[0];
const groupALeafIds = ["catalog::one", "catalog::two"];

function unevenTrack(id: string, metadata: Record<string, string>) {
  return { base: { id, title: id }, type: "signal", config: { url: id }, metadata };
}

// Only some tracks have an Assay.
const unevenRecord = compileTrackCollections([
  {
    version: 1,
    assembly: "hg38",
    id: "uneven",
    grouping: ["Source", "Assay"],
    tracks: [
      unevenTrack("gene50", { Source: "GENCODE" }),
      unevenTrack("gene40", { Source: "GENCODE" }),
      unevenTrack("ccre", { Source: "ENCODE" }),
      unevenTrack("dnase", { Source: "ENCODE", Assay: "DNase" }),
      unevenTrack("chip1", { Source: "ENCODE", Assay: "ChIP" }),
      unevenTrack("chip2", { Source: "ENCODE", Assay: "ChIP" }),
      unevenTrack("blank", {}),
    ],
  },
]).records[0];

let container: HTMLDivElement | undefined;
let root: Root | undefined;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
  }
  container?.remove();
  container = undefined;
  root = undefined;
});

function renderGrid(initialIds: string[] = [], acceptSelection = true, record = collectionRecord) {
  const onSelectionChange = vi.fn<(selectedIds: Set<string>) => void>();
  let setSelectedIds: ((selectedIds: Set<string>) => void) | undefined;
  let setGrouping: ((grouping: string[]) => void) | undefined;

  function Harness() {
    const [selectedIds, setSelection] = useState(() => new Set(initialIds));
    const [grouping, setGroupingState] = useState(() => [...record.grouping]);
    setSelectedIds = setSelection;
    setGrouping = setGroupingState;

    return (
      <CollectionGrid
        collection={record}
        grouping={grouping}
        onGroupingChange={setGroupingState}
        selectedIds={selectedIds}
        onSelectionChange={(nextSelectedIds) => {
          onSelectionChange(nextSelectedIds);
          if (acceptSelection) {
            setSelection(nextSelectedIds);
          }
        }}
      />
    );
  }

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root?.render(<Harness />));

  return {
    onSelectionChange,
    setSelectedIds: (ids: string[]) => {
      act(() => setSelectedIds?.(new Set(ids)));
    },
    setGrouping: (grouping: string[]) => {
      act(() => setGrouping?.(grouping));
    },
  };
}

function columnHeaders() {
  return Array.from(
    container?.querySelectorAll<HTMLElement>('[role="columnheader"]') ?? [],
    (header) => header.textContent?.trim(),
  ).filter(Boolean);
}

function getRow(label: string) {
  const row = Array.from(container?.querySelectorAll<HTMLElement>('[role="row"]') ?? []).find(
    (candidate) => candidate.textContent?.includes(label),
  );
  if (!row) {
    throw new Error(`Could not find row labeled ${label}`);
  }
  return row;
}

function getRowCheckbox(label: string) {
  const checkbox = getRow(label).querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!checkbox) {
    throw new Error(`Could not find checkbox for row labeled ${label}`);
  }
  return checkbox;
}

function isIndeterminate(label: string) {
  return getRowCheckbox(label).getAttribute("data-indeterminate") === "true";
}

function lastEmittedIds(onSelectionChange: ReturnType<typeof vi.fn<(ids: Set<string>) => void>>) {
  return onSelectionChange.mock.lastCall?.[0] ?? new Set<string>();
}

function clickCheckbox(label: string) {
  act(() => getRowCheckbox(label).click());
}

function expandGroup(label: string) {
  const button = getRow(label).querySelector<HTMLButtonElement>("button");
  if (!button) {
    throw new Error(`Could not find expansion button for row labeled ${label}`);
  }
  act(() => button.click());
}

async function setQuickFilter(value: string) {
  let input = container?.querySelector<HTMLInputElement>('input[placeholder="Search…"]');
  if (!input) {
    const trigger = container?.querySelector<HTMLButtonElement>('button[aria-label="Search"]');
    if (!trigger) {
      throw new Error("Could not find quick-filter trigger");
    }
    act(() => trigger.click());
    input = container?.querySelector<HTMLInputElement>('input[placeholder="Search…"]');
  }
  if (!input) {
    throw new Error("Could not find quick-filter input");
  }

  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  valueSetter?.call(input, value);
  await act(async () => {
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
  });
}

describe("CollectionGrid grouped selection", () => {
  it("presents none, partial, and full descendant selection correctly at nested levels", () => {
    const grid = renderGrid();

    expect(getRowCheckbox("Group A").checked).toBe(false);
    expect(isIndeterminate("Group A")).toBe(false);

    grid.setSelectedIds(["catalog::one"]);
    expect(getRowCheckbox("Group A").checked).toBe(false);
    expect(isIndeterminate("Group A")).toBe(true);

    grid.setSelectedIds(groupALeafIds);
    expect(getRowCheckbox("Group A").checked).toBe(true);
    expect(isIndeterminate("Group A")).toBe(false);

    expandGroup("Group A");
    expect(getRowCheckbox("Nested A").checked).toBe(true);

    grid.setSelectedIds(["catalog::one"]);
    expect(getRowCheckbox("Nested A").checked).toBe(false);
    expect(isIndeterminate("Nested A")).toBe(true);
    expect(isIndeterminate("Group A")).toBe(true);
  });

  it("selects and deselects group descendants without emitting synthetic group IDs", () => {
    const grid = renderGrid();

    clickCheckbox("Group A");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(groupALeafIds));
    expect(getRowCheckbox("Group A").checked).toBe(true);

    expandGroup("Group A");
    clickCheckbox("Nested A");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set());
    expect(getRowCheckbox("Nested A").checked).toBe(false);
    expect(getRowCheckbox("Group A").checked).toBe(false);

    clickCheckbox("Nested A");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(groupALeafIds));
    expect(getRowCheckbox("Nested A").checked).toBe(true);
    expect(getRowCheckbox("Group A").checked).toBe(true);

    clickCheckbox("Group A");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set());
    expect(getRowCheckbox("Group A").checked).toBe(false);
  });

  it("updates nested groups after individual leaf changes", () => {
    const grid = renderGrid(groupALeafIds);
    expandGroup("Group A");
    expandGroup("Nested A");

    clickCheckbox("Track one");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(["catalog::two"]));
    expect(isIndeterminate("Nested A")).toBe(true);
    expect(isIndeterminate("Group A")).toBe(true);

    clickCheckbox("Track one");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(groupALeafIds));
    expect(getRowCheckbox("Nested A").checked).toBe(true);
    expect(getRowCheckbox("Group A").checked).toBe(true);
  });

  it("removes stale group selection when a filter is cleared without changing leaf IDs", async () => {
    const grid = renderGrid();
    expandGroup("Group A");
    expandGroup("Nested A");

    await setQuickFilter("Track one");
    clickCheckbox("Track one");

    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(["catalog::one"]));
    expect(getRowCheckbox("Group A").checked).toBe(true);
    const callbackCount = grid.onSelectionChange.mock.calls.length;

    await setQuickFilter("");

    expect(getRowCheckbox("Group A").checked).toBe(false);
    expect(isIndeterminate("Group A")).toBe(true);
    expect(grid.onSelectionChange).toHaveBeenCalledTimes(callbackCount);
    for (const [emittedIds] of grid.onSelectionChange.mock.calls) {
      expect(emittedIds).toEqual(new Set(["catalog::one"]));
    }
  });

  it("regroups, keeping the selection and showing the columns grouping doesn't use", () => {
    const grid = renderGrid(groupALeafIds);
    expect(columnHeaders()).toEqual(["Track"]);
    expect(getRowCheckbox("Group A").checked).toBe(true);

    grid.setGrouping(["subgroup"]);
    expect(columnHeaders()).toEqual(["Track", "category"]);
    expect(getRowCheckbox("Nested A").checked).toBe(true);
    expect(getRowCheckbox("Nested B").checked).toBe(false);

    grid.setGrouping([]);
    expect(columnHeaders()).toEqual(["Track", "category", "subgroup"]);
    expect(getRowCheckbox("Track one").checked).toBe(true);
    expect(getRowCheckbox("Track three").checked).toBe(false);
    expect(grid.onSelectionChange).not.toHaveBeenCalled();
  });

  it("regroups tracks with uneven metadata without selecting others", () => {
    const selected = ["uneven::gene50", "uneven::ccre", "uneven::chip1", "uneven::chip2"];
    const grid = renderGrid(selected, true, unevenRecord);

    grid.setGrouping(["Assay"]);
    grid.setGrouping(["Assay", "Source"]);

    expect(grid.onSelectionChange).not.toHaveBeenCalled();
    expect(getRowCheckbox("GENCODE (2)").checked).toBe(false);
    expect(isIndeterminate("GENCODE (2)")).toBe(true);
    expect(getRowCheckbox("ENCODE (1)").checked).toBe(true);
  });

  it.each([[["Source", "Assay"]], [["Assay", "Source"]]])(
    "orders rows grouped by %j as the selected tracks tree does",
    (grouping) => {
      const grid = renderGrid([], true, unevenRecord);
      grid.setGrouping(grouping);
      const titles = new Map(unevenRecord.rows.map((row) => [row.id, row.title]));
      const gridLabels = Array.from(
        container?.querySelectorAll<HTMLElement>('[role="row"][aria-level="1"]') ?? [],
        (row) => {
          const id = row.dataset.id ?? "";
          return id.startsWith("auto-generated-row-") ? id.split("/").at(-1) : titles.get(id);
        },
      );
      const tree = buildSelectedTree({
        collection: unevenRecord,
        grouping,
        selectedIds: new Set(unevenRecord.trackIds),
      });

      expect(gridLabels).toEqual(tree?.children?.map((node) => node.label));
    },
  );

  it("keeps the accepted controlled presentation when a selection increase is rejected", () => {
    const grid = renderGrid([], false);

    clickCheckbox("Group A");
    expect(lastEmittedIds(grid.onSelectionChange)).toEqual(new Set(groupALeafIds));
    expect(getRowCheckbox("Group A").checked).toBe(false);
    expect(isIndeterminate("Group A")).toBe(false);
  });
});
