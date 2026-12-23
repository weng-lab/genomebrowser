// @vitest-environment jsdom

import { useGridApiRef, type GridApi } from "@mui/x-data-grid-premium";
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { CollectionsProvider, CollectionsScope } from "../features/collections/CollectionsProvider";
import { TrackGrid } from "../features/collections/components/CollectionGrids";
import type { TrackActions } from "../features/collections/components/TrackMenus";
import type { MetadataRecord } from "../features/browser/trackMetadata";
import { trackRow, metadataColumns, type TrackRow } from "../features/collections/views";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
});

const track = (id: string, metadata: MetadataRecord): TrackRow =>
  trackRow({
    id: `signals::${id}`,
    collectionId: "signals",
    entry: {
      type: "bigwig",
      base: { title: id, display: "full", height: 30, color: "#2266aa" },
      config: { url: `https://example.org/${id}.bigWig` },
      metadata,
    },
  });

// Only some tracks have an Assay.
const uneven = [
  track("gene50", { Source: "GENCODE" }),
  track("gene40", { Source: "GENCODE" }),
  track("ccre", { Source: "ENCODE" }),
  track("dnase", { Source: "ENCODE", Assay: "DNase" }),
  track("chip1", { Source: "ENCODE", Assay: "ChIP" }),
  track("chip2", { Source: "ENCODE", Assay: "ChIP" }),
  track("blank", {}),
];

const noActions: TrackActions = { copy: vi.fn(), move: vi.fn(), remove: vi.fn() };

/** The grid as the Collections page shows it, keeping the selection it reports. */
function renderGrid(
  initialRows: TrackRow[],
  {
    grouping = [],
    groupedTrackLabel,
    sourceId,
  }: { grouping?: string[]; groupedTrackLabel?: string; sourceId?: string } = {},
) {
  const onSelect = vi.fn<(ids: string[]) => void>();
  let api: GridApi | null = null;
  let setRows: (rows: TrackRow[]) => void = () => {};
  function Page() {
    const apiRef = useGridApiRef();
    const [rows, changeRows] = useState(initialRows);
    useEffect(() => {
      api = apiRef.current;
      setRows = changeRows;
    }, [apiRef]);
    const [selected, setSelected] = useState<readonly string[]>([]);
    return (
      <TrackGrid
        apiRef={apiRef}
        panelAnchor={null}
        tracks={rows}
        rows={rows}
        initialGrouping={grouping}
        groupedTrackLabel={groupedTrackLabel}
        selected={selected}
        onSelect={(ids) => {
          onSelect(ids);
          setSelected(ids);
        }}
        selectionBar={null}
        sourceId={sourceId}
        actions={noActions}
        empty="No tracks here yet."
      />
    );
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <CollectionsProvider>
        <CollectionsScope assembly="hg38">
          <Page />
        </CollectionsScope>
      </CollectionsProvider>,
    ),
  );
  return {
    selected: () => onSelect.mock.lastCall?.[0],
    filter: (field: string, operator: string, value: string) =>
      act(() => api!.setFilterModel({ items: [{ id: 1, field, operator, value }] })),
    setRows: (rows: TrackRow[]) => act(() => setRows(rows)),
  };
}

const headers = () =>
  [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')]
    .map((header) => header.textContent.trim())
    .filter(Boolean);

function row(label: string) {
  const found = [...document.querySelectorAll<HTMLElement>('[role="row"]')].find((each) =>
    each.textContent.includes(label),
  );
  if (!found) throw new Error(`No row shows ${label}`);
  return found;
}

const checkbox = (label: string) => row(label).querySelector<HTMLInputElement>("input")!;

function click(element: HTMLElement | null | undefined) {
  expect(element).toBeTruthy();
  act(() => element?.click());
}

/** The columns the Columns panel offers to show or hide. */
const panelColumns = () =>
  [...document.querySelectorAll<HTMLElement>(".MuiDataGrid-columnsManagement label")].map((label) =>
    label.textContent.trim(),
  );

/** Opens a group row. */
const expand = (label: string) => click(row(label).querySelector<HTMLElement>("button"));

/** Chooses an item of a column's menu, such as "Group by Assay". */
function chooseFromColumnMenu(column: string, item: string) {
  click(document.querySelector<HTMLElement>(`[aria-label="${column} column menu"]`));
  click(
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (each) => each.textContent.trim() === item,
    ),
  );
}

it("shows each metadata field as a column, in the order the tracks first use them", () => {
  renderGrid([
    track("one", { Assay: "DNase", Target: "none", Sample: "S1", Site: "A", Sex: "F" }),
    track("two", { Age: 41, Assay: "ChIP" }),
  ]);
  expect(headers()).toEqual([
    "Name",
    "Type",
    "File type",
    "Assay",
    "Target",
    "Sample",
    "Site",
    "Sex",
    "Age",
  ]);
});

it("filters metadata of a few text values by a list of them, and numbers as numbers", () => {
  const samples = Array.from({ length: 31 }, (_, index) =>
    track(`s${index}`, { Sample: `S${index}`, Age: 20 + index, Sex: index % 2 ? "F" : "M" }),
  );
  expect(metadataColumns([...samples, track("flagged", { Sex: "F", Done: true })])).toEqual([
    { name: "Sample", type: "text" },
    { name: "Age", type: "number" },
    { name: "Sex", type: "text", values: ["F", "M"] },
    { name: "Done", type: "text", values: ["true"] },
  ]);
});

it("lists text as a category when its values are short and repeat, and filters notes as free text", () => {
  const notes = [
    "Strong peaks at promoters",
    "Rerun after the flow cell failed",
    "Low depth, use with care",
  ];
  const tracks = Array.from({ length: 12 }, (_, index) =>
    track(`t${index}`, {
      Tissue: index % 3 ? "Liver" : "Lung",
      Notes: notes[index % 3] + ` (${index})`,
      Batch: `B${index}`,
      Protocol: "Fixed with formaldehyde, sonicated, and size-selected before library prep",
    }),
  );
  expect(
    metadataColumns([...tracks, track("few", { Pair: "P1" }), track("two", { Pair: "P2" })]),
  ).toEqual([
    { name: "Tissue", type: "text", values: ["Liver", "Lung"] },
    // Mostly distinct values, once there are ten or more, are free text.
    { name: "Notes", type: "text" },
    { name: "Batch", type: "text" },
    // So are values too long to list.
    { name: "Protocol", type: "text" },
    // A few values list, distinct or not.
    { name: "Pair", type: "text", values: ["P1", "P2"] },
  ]);
});

it("keeps a column's filter when new values would make it another kind of column", () => {
  const liver = track("liver", { Tissue: "Liver" });
  const grid = renderGrid([liver, track("lung", { Tissue: "Lung" })]);
  grid.filter("metadata:Tissue", "is", "Liver");
  const shown = () =>
    [...document.querySelectorAll('[role="gridcell"][data-field="title"]')].map(
      (title) => title.textContent,
    );
  expect(shown()).toEqual(["liver"]);

  // A value too long to list would make the column free text, which has no "is" filter.
  grid.setRows([liver, track("long", { Tissue: "Lung, ".repeat(10) })]);
  expect(shown()).toEqual(["liver"]);
});

it("shows a user's tracks with their metadata A–Z", () => {
  renderGrid(uneven, { sourceId: "8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e" });
  // Saved tracks don't keep the order of their fields. The Library's keep it.
  expect(headers()).toEqual(["Name", "Type", "File type", "Assay", "Source"]);
});

it("opens grouped by the collection's grouping, and a group's checkbox selects its tracks", () => {
  const grid = renderGrid(uneven, { grouping: ["Source", "Assay"] });
  // The grouping column names the tracks, and the grouped fields label the groups.
  expect(headers()).toEqual(["Name", "Type", "File type"]);

  click(checkbox("ENCODE (4)"));
  expect(grid.selected()).toEqual([
    "signals::ccre",
    "signals::dnase",
    "signals::chip1",
    "signals::chip2",
  ]);
  expect(checkbox("ENCODE (4)").checked).toBe(true);
  expect(checkbox("GENCODE (2)").checked).toBe(false);
});

it("keeps grouped columns hidden, out of the Columns panel, until nothing groups by them", () => {
  renderGrid(uneven, { grouping: ["Source"] });
  chooseFromColumnMenu("Assay", "Manage columns");
  expect(panelColumns()).toEqual(["Type", "File type", "Assay"]);
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });

  chooseFromColumnMenu("Name", "Stop grouping by Source");
  expect(headers()).toEqual(["Name", "Type", "File type", "Source", "Assay"]);
  chooseFromColumnMenu("Assay", "Manage columns");
  expect(panelColumns()).toEqual(["Type", "File type", "Source", "Assay"]);
});

it("shows the former short-label column after ungrouping and keeps the column the user hid", () => {
  const genomeTracks = [
    track("GENCODE 50 basic", { Release: "v50", "Annotation set": "Basic" }),
    track("GENCODE 50 comprehensive", { Release: "v50", "Annotation set": "Comprehensive" }),
  ];
  renderGrid(genomeTracks, { grouping: ["Release"], groupedTrackLabel: "Annotation set" });
  expect(headers()).toEqual(["Annotation set", "Type", "File type"]);
  expand("v50 (2)");
  expect(row("Basic").textContent).not.toContain("GENCODE 50 basic");

  chooseFromColumnMenu("File type", "Manage columns");
  const fileType = [...document.querySelectorAll(".MuiDataGrid-columnsManagement label")].find(
    (label) => label.textContent === "File type",
  );
  click(fileType?.querySelector<HTMLInputElement>("input"));
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });

  chooseFromColumnMenu("Annotation set", "Stop grouping by Release");
  expect(headers()).toEqual(["Name", "Type", "Release", "Annotation set"]);
  expect(row("GENCODE 50 basic").textContent).toContain("Basic");
});

it("regroups from the column menus without selecting tracks nobody chose", () => {
  const grid = renderGrid(uneven, { grouping: ["Source", "Assay"] });
  expand("GENCODE (2)");
  expand("ENCODE (4)");
  click(checkbox("gene50"));
  click(checkbox("ccre"));
  click(checkbox("ChIP (2)"));
  const chosen = ["signals::gene50", "signals::ccre", "signals::chip1", "signals::chip2"];
  expect(grid.selected()).toEqual(chosen);

  chooseFromColumnMenu("Name", "Stop grouping by Source");
  chooseFromColumnMenu("Source", "Group by Source");

  // Tracks without an Assay group by Source, before the Assay groups.
  expect(grid.selected()).toEqual(chosen);
  expect(checkbox("GENCODE (2)").checked).toBe(false);
  expect(checkbox("ENCODE (1)").checked).toBe(true);
  expect(checkbox("ChIP (2)").checked).toBe(true);
  expect(checkbox("DNase (1)").checked).toBe(false);
  // A grouped column shows again once nothing groups by it.
  chooseFromColumnMenu("Name", "Stop grouping by Assay");
  expect(headers()).toEqual(["Name", "Type", "File type", "Assay"]);
});
