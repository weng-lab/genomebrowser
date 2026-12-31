// @vitest-environment jsdom

import { NotificationProvider } from "../../shared/ui/notifications";
import { useGridApiRef, type GridApi } from "@mui/x-data-grid-premium";
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  CollectionsProvider,
  CollectionsScope,
} from "../../features/collections/CollectionsProvider";
import { CollectionTracks } from "../../features/collections/components/CollectionTracks";
import type { TrackActions } from "../../features/collections/components/TrackMenus";
import type { MetadataRecord } from "../../features/browser/trackMetadata";
import { listedValues, trackRow, type TrackRow } from "../../features/collections/views";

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

const noActions: TrackActions = { copy: vi.fn(), move: vi.fn(), reorder: vi.fn(), remove: vi.fn() };

/** The grid as the Collections page shows it, keeping the selection it reports. */
function renderGrid(
  initialRows: TrackRow[],
  {
    grouping = [],
    groupedTrackLabel,
    collectionId,
  }: { grouping?: string[]; groupedTrackLabel?: string; collectionId?: string } = {},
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
      <CollectionTracks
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
        collectionId={collectionId}
        actions={noActions}
        onRemoveFromSession={vi.fn()}
        empty="No tracks here yet."
      />
    );
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <NotificationProvider>
        <CollectionsProvider>
          <CollectionsScope assembly="hg38">
            <Page />
          </CollectionsScope>
        </CollectionsProvider>
      </NotificationProvider>,
    ),
  );
  return {
    selected: () => onSelect.mock.lastCall?.[0],
    filter: (field: string, operator: string, value: string) =>
      act(() => api!.setFilterModel({ items: [{ id: 1, field, operator, value }] })),
    group: (field: string) => act(() => api!.setRowGroupingModel([field])),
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
    "Assembly",
    "Track type",
    "File type",
    "Assay",
    "Target",
    "Sample",
    "Site",
    "Sex",
    "Age",
  ]);
});

it("lists text's values to filter by when they're short and repeat, and not notes'", () => {
  const every = (count: number, value: (index: number) => string) =>
    Array.from({ length: count }, (_, index) => value(index));
  expect(listedValues(every(12, (index) => (index % 3 ? "Liver" : "Lung")))).toEqual([
    "Liver",
    "Lung",
  ]);
  // A few values list, distinct or not. Mostly distinct ones, once there are ten or more, don't.
  expect(listedValues(["P2", "P10", "P1"])).toEqual(["P1", "P2", "P10"]);
  expect(listedValues(every(12, (index) => `B${index}`))).toBeUndefined();
  // Nor do more than thirty, however often each repeats, or values too long to list.
  expect(listedValues(every(93, (index) => `S${index % 31}`))).toBeUndefined();
  expect(
    listedValues(every(12, () => "Fixed with formaldehyde, sonicated, and size-selected")),
  ).toBeUndefined();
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

it("offers edits on a user's tracks, with their metadata A–Z, and none on the Library's", () => {
  const edits = () => document.querySelectorAll('.track-table-edit, [aria-label="Expand"]').length;
  const grid = renderGrid(uneven, { collectionId: "8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e" });
  // Saved tracks don't keep the order of their fields. The Library's keep it.
  expect(headers()).toEqual([
    "Name",
    "Assembly",
    "Track type",
    "File type",
    "Display",
    "Color",
    "Height",
    "Assay",
    "Source",
    "Files",
  ]);
  expect(edits()).toBeGreaterThan(uneven.length);
  click(checkbox("gene50"));
  expect(grid.selected()).toEqual(["signals::gene50"]);
  const setField = () => document.querySelector('button[aria-label="Set field"]');
  expect(setField()).not.toBeNull();

  act(() => root!.unmount());
  container!.remove();
  renderGrid(uneven);
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "File type", "Source", "Assay"]);
  expect(edits()).toBe(0);
  click(checkbox("gene50"));
  expect(setField()).toBeNull();
});

it.each([
  { by: "type", groups: ["Signal (2)", "Regions (1)"] },
  { by: "display", groups: ["full (2)", "dense (1)"] },
  { by: "height", groups: ["30 (2)", "12 (1)"] },
  { by: "metadata:Paired", groups: ["True (2)", "False (1)"] },
])("names groups by $by as the column shows them, without a cell's controls", ({ by, groups }) => {
  const peaks = track("peaks", { Paired: false });
  const grid = renderGrid(
    [
      track("liver", { Paired: true }),
      track("lung", { Paired: true }),
      trackRow({
        ...peaks,
        entry: {
          ...peaks.entry,
          type: "bigbed",
          base: { ...peaks.entry.base, display: "dense", height: 12 },
        },
      }),
    ],
    { collectionId: "8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e" },
  );
  grid.group(by);
  const rows = [...document.querySelectorAll<HTMLElement>('[role="row"][data-id]')];
  expect(rows.map((each) => each.textContent)).toEqual(groups);
  for (const each of rows) expect(each.querySelector(".track-table-edit")).toBeNull();
});

it("opens grouped by the collection's grouping, and a group's checkbox selects its tracks", () => {
  const grid = renderGrid(uneven, { grouping: ["Source", "Assay"] });
  // The grouping column names the tracks, and the grouped fields label the groups.
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "File type"]);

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

it("distinguishes a saved Assembly metadata field from the collection assembly", () => {
  renderGrid([track("old", { Assembly: "legacy value" })]);
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "File type", "Assembly (metadata)"]);
  expect(row("old").textContent).toContain("hg38");
  expect(row("old").textContent).toContain("legacy value");
});

it("keeps grouped columns hidden, out of the Columns panel, until nothing groups by them", () => {
  renderGrid(uneven, { grouping: ["Source"] });
  chooseFromColumnMenu("Assay", "Manage columns");
  expect(panelColumns()).toEqual(["Assembly", "Track type", "File type", "Assay"]);
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });

  chooseFromColumnMenu("Name", "Stop grouping by Source");
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "File type", "Source", "Assay"]);
  chooseFromColumnMenu("Assay", "Manage columns");
  expect(panelColumns()).toEqual(["Assembly", "Track type", "File type", "Source", "Assay"]);
});

it("shows the former short-label column after ungrouping and keeps the column the user hid", () => {
  const genomeTracks = [
    track("GENCODE 50 basic", { Release: "v50", "Annotation set": "Basic" }),
    track("GENCODE 50 comprehensive", { Release: "v50", "Annotation set": "Comprehensive" }),
  ];
  renderGrid(genomeTracks, { grouping: ["Release"], groupedTrackLabel: "Annotation set" });
  expect(headers()).toEqual(["Annotation set", "Assembly", "Track type", "File type"]);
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
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "Release", "Annotation set"]);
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
  expect(headers()).toEqual(["Name", "Assembly", "Track type", "File type", "Assay"]);
});
