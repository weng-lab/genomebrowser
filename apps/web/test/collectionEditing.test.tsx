// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import type { TrackMetadata } from "@weng-lab/genomebrowser";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { trackModule } from "../features/browser/trackModules";
import type { TrackEntry } from "../features/collections/schema";
import { button, click, enter, field, leave, menuItem, press } from "./domInput";
import { installSessionServer, type SessionServer } from "./sessionServer";
import { bigBedWithColumns, trackFiles } from "./trackFiles";

// The Collections page and the workspace are real. Next routing, Clerk, and `fetch` are replaced;
// see workspaceApp.tsx and sessionServer.ts.

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let server: SessionServer;

beforeEach(() => {
  server = installSessionServer();
  server.remoteControl.set("user_alice", false);
  stubLayout();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const host = "https://data.example.test";
const collectionId = "8f0b6a3e-0e5f-4d6b-9c55-1d2a3b4c5d6e";

const signal = (title: string, metadata?: TrackMetadata): TrackEntry => ({
  type: "bigwig",
  base: { title, display: "full", height: 80, color: "#2266aa" },
  config: { url: `${host}/${title}.bw`, fillWithZero: false },
  ...(metadata && { metadata }),
});
const regions = (title: string, metadata?: TrackMetadata): TrackEntry => ({
  type: "bigbed",
  base: { title, display: "squish", height: 30, color: "#aa2266" },
  config: { url: `${host}/${title}.bb`, rowHeight: 10, bedSchema: "bed6" },
  ...(metadata && { metadata }),
});

/** Opens the page on a collection of these tracks, beside an empty one when `other` names it. */
async function openCollection(entries: TrackEntry[], other?: string) {
  const now = new Date();
  server.collections = [
    {
      id: collectionId,
      assembly: "hg38",
      name: "Liver study",
      builtIn: null,
      tracks: entries.map((entry) => ({ id: crypto.randomUUID(), entry })),
      createdAt: now,
      updatedAt: now,
    },
    ...(other
      ? [
          {
            id: crypto.randomUUID(),
            assembly: "hg38",
            name: other,
            builtIn: null,
            tracks: [],
            createdAt: now,
            updatedAt: now,
          },
        ]
      : []),
  ];
  route.reset(`/collections/${collectionId}`);
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(titles()).toHaveLength(entries.length));
}

const text = () => document.body.textContent ?? "";
const saved = (index: number) => server.collections[0].tracks[index].entry;
/** The table's rows, in order, less any panels. */
const rows = () =>
  [...document.querySelectorAll<HTMLElement>('[role="row"][data-id]')].filter((row) =>
    row.querySelector('[data-field="title"]'),
  );
const cell = (index: number, column: string) =>
  rows()[index].querySelector<HTMLElement>(`[role="gridcell"][data-field="${column}"]`)!;
const titles = () => rows().map((_, index) => cell(index, "title").textContent);
const headers = () =>
  [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')]
    .map((header) => header.textContent.trim())
    .filter(Boolean);
/** The open row panel; tests open one at a time. */
const panel = () => document.querySelector<HTMLElement>(".MuiDataGrid-detailPanel")!;
/** The alert above the table for edits that aren't saved. */
const unsaved = () =>
  [...document.querySelectorAll<HTMLElement>('[role="alert"]')].find(
    (alert) => !alert.closest(".MuiDataGrid-detailPanel") && /saved\./.test(alert.textContent),
  );

async function openPanel(index: number) {
  await click(rows()[index].querySelector('button[aria-label="Expand"]'));
  await vi.waitFor(() => expect(panel()).not.toBeNull());
}
const select = (index: number) => click(rows()[index].querySelector('input[type="checkbox"]'));

/** Types into a row's cell, from its pencil. */
async function editCell(index: number, column: string, value: string) {
  await click(cell(index, column).querySelector('button[aria-label^="Edit "]'));
  const input = await vi.waitFor(() => {
    const found = cell(index, column).querySelector("input");
    expect(found).not.toBeNull();
    return found!;
  });
  await enter(input, value);
  await press(input, "Enter");
}

/** Chooses from a dropdown cell's list. */
async function chooseInCell(index: number, column: string, option: string) {
  await click(cell(index, column).querySelector("button"));
  const options = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(found.length).toBeGreaterThan(0);
    return found;
  });
  const labels = options.map((each) => each.textContent);
  await click(options.find((each) => each.textContent === option));
  return labels;
}

/** Chooses an item of a column's menu, such as "Rename field". */
async function chooseFromColumnMenu(column: string, item: string) {
  await click(button(`${column} column menu`));
  await vi.waitFor(() => expect(menuItem(item)).toBeDefined());
  await click(menuItem(item));
}

it("saves edits made in quick succession together, sending only what changed, with one Undo", async () => {
  await openCollection([signal("liver", { Assay: "ATAC" }), signal("lung"), regions("peaks")]);
  expect(headers()).toEqual([
    "Name",
    "Track type",
    "File type",
    "Display",
    "Color",
    "Height",
    "Assay",
    "Files",
  ]);

  // The pause before saving passes only while the test waits, however slow the machine is.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await editCell(0, "title", "Liver ATAC");
  await chooseInCell(1, "display", "dense");
  await editCell(0, "metadata:Assay", "ATAC-seq");
  // Shown at once, with how it stands beside the name until it's saved.
  await vi.waitFor(() => expect(titles()).toEqual(["Liver ATACSaving…", "lungSaving…", "peaks"]));
  await vi.waitFor(() => expect(text()).toContain("Saved 2 tracks"));
  expect(titles()).toEqual(["Liver ATAC", "lung", "peaks"]);
  const [liver, lung] = server.collections[0].tracks;
  expect(server.trackEdits).toEqual([
    [
      {
        trackId: liver.id,
        change: { base: { title: "Liver ATAC" }, metadata: { set: { Assay: "ATAC-seq" } } },
      },
      { trackId: lung.id, change: { base: { display: "dense" } } },
    ],
  ]);

  await click(button("Undo"));
  await vi.waitFor(() => expect(titles()).toEqual(["liver", "lung", "peaks"]));
  expect([saved(0), saved(1)]).toEqual([signal("liver", { Assay: "ATAC" }), signal("lung")]);
});

it("changes a type's settings from a row's panel, on every selected track of that type at once", async () => {
  await openCollection([signal("liver"), signal("lung"), regions("peaks"), signal("heart")]);
  await openPanel(0);
  const changeAll = () =>
    [...panel().querySelectorAll("label")].find((label) =>
      label.textContent.startsWith("Change all"),
    );
  expect(changeAll()).toBeUndefined();
  for (const index of [0, 1, 2]) await select(index);
  expect(changeAll()?.textContent).toBe("Change all 2 selected tracks of this type");
  await click(changeAll()!.querySelector("input"));

  await enter(field(panel(), "Minimum"), "0");
  await enter(field(panel(), "Maximum"), "25");
  await leave(field(panel(), "Maximum"));
  await vi.waitFor(() => expect(text()).toContain("Saved 2 tracks"));
  const range = { yRange: { min: 0, max: 25 } };
  expect(server.collections[0].tracks.map(({ entry }) => entry.config)).toEqual([
    { ...signal("liver").config, ...range },
    { ...signal("lung").config, ...range },
    regions("peaks").config,
    signal("heart").config,
  ]);
  expect(server.trackEdits).toHaveLength(1);

  // One Undo takes it back on both, and in the form.
  await click(button("Undo"));
  await vi.waitFor(() => expect(saved(1)).toEqual(signal("lung")));
  expect(saved(0)).toEqual(signal("liver"));
  await vi.waitFor(() => expect(field(panel(), "Maximum").value).toBe(""));
  await enter(field(panel(), "Height"), "120");
  await leave(field(panel(), "Height"));
  await vi.waitFor(() => expect(saved(1).base.height).toBe(120));
  await click(button("Undo"));
  await vi.waitFor(() => expect(field(panel(), "Height").value).toBe("80"));

  // A title is the track's own. It waits for its field to be left, as a sorted row would move.
  const title = field(panel(), "Title");
  await enter(title, "Liver, day 3");
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 600);
      }),
  );
  expect(titles()[0]).toBe("liver");
  await leave(title);
  await vi.waitFor(() => expect(text()).toContain("Saved Liver, day 3"));
  expect(titles()).toEqual(["Liver, day 3", "lung", "peaks", "heart"]);
});

it("changes a track's type to another that reads its file, bringing each type's settings back", async () => {
  // Ten columns: enough for cCREs, and not a gene file.
  server.files.set(`${host}/peaks.bb`, bigBedWithColumns(10, 9));
  await openCollection([regions("peaks", { Tissue: "Liver" }), signal("liver")]);
  expect(cell(0, "type").textContent).toBe("Regions");

  // Refused, the row says why, and the track stays as it was.
  expect(await chooseInCell(0, "type", "Genes (bigGenePred)")).toEqual([
    "Regions",
    "Genes (bigGenePred)",
    "cCREs",
  ]);
  await vi.waitFor(() => expect(titles()[0]).toBe("peaksType not changed"));
  expect(unsaved()?.textContent).toContain("1 track has a change that isn’t saved.");
  await openPanel(0);
  expect(panel().querySelector('[role="alert"]')?.textContent).toContain(
    "This track’s file can’t show as Genes (bigGenePred). The BigBed file has 10 columns",
  );
  await click(button("Revert", panel()));
  expect(titles()[0]).toBe("peaks");
  expect(cell(0, "type").textContent).toBe("Regions");
  expect(unsaved()).toBeUndefined();
  expect(server.trackEdits).toEqual([]);

  // A type its file has keeps what both types have, and drops what only the old one does.
  await chooseInCell(0, "type", "cCREs");
  await vi.waitFor(() => expect(text()).toContain("Saved peaks"));
  const { config, ...peaks } = regions("peaks", { Tissue: "Liver" });
  const { bedSchema: _bedSchema, ...shared } = config;
  expect(saved(0)).toEqual({ ...peaks, type: "ccre-bigbed", config: shared });

  // Back again, it has the settings it had, without an Undo. A cCRE file isn't offered as genes.
  expect(await chooseInCell(0, "type", "Regions")).toEqual(["Regions", "cCREs"]);
  await vi.waitFor(() => expect(saved(0)).toEqual(regions("peaks", { Tissue: "Liver" })));
});

it("saves a type chosen just before leaving the collection, once its file is checked", async () => {
  server.files.set(`${host}/peaks.bb`, bigBedWithColumns(10, 9));
  await openCollection([regions("peaks"), signal("liver")], "Heart study");
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const serve = globalThis.fetch;
  vi.stubGlobal("fetch", async (...request: Parameters<typeof fetch>) => {
    if (request[0] === `${host}/peaks.bb`) await held;
    return serve(...request);
  });
  await chooseInCell(0, "type", "cCREs");
  expect(titles()[0]).toBe("peaksChecking…");

  const other = [...document.querySelectorAll('[role="treeitem"] .MuiTreeItem-content')].find(
    (item) => item.textContent.startsWith("Heart study"),
  );
  await click(other);
  await vi.waitFor(() => expect(titles()).toEqual([]));
  answer();
  await vi.waitFor(() => expect(text()).toContain("Saved peaks"));
  expect(saved(0).type).toBe("ccre-bigbed");
});

it("shows the URL being checked when a row's panel closes and opens again, and saves one entered instead", async () => {
  await openCollection([signal("liver")]);
  const [slow, second] = [`${host}/slow.bw`, `${host}/second.bw`];
  for (const url of [slow, second]) server.files.set(url, trackFiles.bigWig);
  const serve = globalThis.fetch;
  vi.stubGlobal("fetch", async (...request: Parameters<typeof fetch>) =>
    request[0] === slow ? new Promise(() => {}) : serve(...request),
  );
  const url = () => panel().querySelector<HTMLInputElement>('input[type="url"]')!;
  await openPanel(0);
  await enter(url(), slow);
  await press(url(), "Enter");
  await click(rows()[0].querySelector('button[aria-label="Collapse"]'));
  await vi.waitFor(() => expect(panel()).toBeNull());

  await openPanel(0);
  expect(url().value).toBe(slow);
  expect(panel().textContent).toContain("Checking the file");
  await enter(url(), second);
  await press(url(), "Enter");
  await vi.waitFor(() => expect(saved(0).config.url).toBe(second));
});

it("says a file failed when its row's panel is closed, and why once it opens again", async () => {
  await openCollection([signal("liver")]);
  const missing = `${host}/missing.bw`;
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const serve = globalThis.fetch;
  vi.stubGlobal("fetch", async (...request: Parameters<typeof fetch>) => {
    if (request[0] !== missing) return serve(...request);
    await held;
    return new Response(null, { status: 404 });
  });
  const url = () => panel().querySelector<HTMLInputElement>('input[type="url"]')!;
  await openPanel(0);
  await enter(url(), missing);
  await press(url(), "Enter");
  await click(rows()[0].querySelector('button[aria-label="Collapse"]'));
  await vi.waitFor(() => expect(panel()).toBeNull());
  answer();
  const reason = "The BigWig file request returned HTTP 404.";
  await vi.waitFor(() => expect(text()).toContain(`liver: ${reason}`));

  await openPanel(0);
  expect(url().value).toBe(missing);
  expect(panel().textContent).toContain(reason);
  expect(saved(0)).toEqual(signal("liver"));
});

it("offers each track the types its file is likely to be, under the type of file they read", async () => {
  const genes = { ...regions("genes"), type: "gene" };
  await openCollection([signal("liver"), regions("peaks"), genes]);
  const offered = async (index: number) => {
    await click(cell(index, "type").querySelector("button"));
    const list = await vi.waitFor(() => {
      const found = document.querySelector('[role="listbox"]');
      expect(found).not.toBeNull();
      return found!;
    });
    const items = [...list.children].map((item) => item.textContent);
    // A heading can't be chosen, and leaves the list open.
    await click(list.children[0]);
    expect(document.querySelector('[role="listbox"]')).toBe(list);
    await click(list.querySelector('[aria-selected="true"]'));
    await vi.waitFor(() => expect(document.querySelector('[role="listbox"]')).toBeNull());
    return items;
  };
  expect(await offered(0)).toEqual(["BigWig", "Signal", "Base scores (dynseq)"]);
  expect(await offered(1)).toEqual(["BigBed", "Regions", "Genes (bigGenePred)", "cCREs"]);
  // A gene file would pass the cCRE check and draw wrong.
  expect(await offered(2)).toEqual(["BigBed", "Regions", "Genes (bigGenePred)"]);
  expect([0, 1, 2].map((index) => cell(index, "fileType").textContent)).toEqual([
    "BigWig",
    "BigBed",
    "BigBed",
  ]);
  expect(server.trackEdits).toEqual([]);
});

it("names a track's type by its dataset where that says more", async () => {
  const annotations = (dataset: string): TrackEntry => ({
    type: "ucsc-annotations",
    base: { title: dataset, display: "dense", height: 30, color: "#6e0a28" },
    config: { url: `${host}/${dataset}.bb`, dataset, rowHeight: 14, maxRows: 100 },
  });
  await openCollection([annotations("phastConsElements100way"), annotations("gap")]);
  expect([0, 1].map((index) => cell(index, "type").textContent)).toEqual([
    "Conserved elements",
    "Repeat annotations",
  ]);
});

it("keeps a layered signal's own signals and colors to it, and its type fixed", async () => {
  const layers = {
    assembly: "hg38",
    primary: { id: "blood", label: "Blood", color: "#cc3333" },
    overlays: [{ id: "lung", label: "Lung", color: "#3366cc", url: `${host}/lung.bw` }],
  };
  const blood = signal("blood");
  const plain = signal("liver");
  await openCollection([
    { ...blood, config: { ...blood.config, signal: layers } },
    { ...plain, config: { ...plain.config, smoothing: 3 } },
  ]);
  // Each signal has a color of its own, and no other type draws several.
  expect(cell(0, "type").textContent).toBe("Signal");
  expect(cell(0, "type").querySelector("button")).toBeNull();
  expect(cell(1, "type").querySelector("button")).not.toBeNull();
  expect(["color", "source"].map((column) => cell(0, column).textContent)).toEqual([
    "—",
    "2 files",
  ]);

  await select(0);
  await select(1);
  await openPanel(0);
  expect(panel().textContent).toContain(
    "The signals shown and Restore signal defaults change only this track.",
  );
  const labeled = (label: string) =>
    [...panel().querySelectorAll("label")]
      .find((each) => each.textContent === label)!
      .querySelector("input");
  await click(labeled("Change all 2 selected tracks of this type"));
  await click(labeled("Lung"));
  await click(button("Restore signal defaults", panel()));
  await click(labeled("Fill missing values with zero"));
  await vi.waitFor(() => expect(saved(1).config.fillWithZero).toBe(true));
  // The other track took only the setting that means the same on it.
  expect(saved(1)).toEqual({
    ...plain,
    config: { ...plain.config, smoothing: 3, fillWithZero: true },
  });
  expect(saved(0)).toMatchObject({
    base: { height: 50, color: "#cc3333" },
    config: { fillWithZero: true, signal: { overlays: [{ id: "lung" }] } },
  });
});

it("saves a dropdown cell's choice made with Enter, whose key also reaches the grid", async () => {
  await openCollection([signal("liver")]);
  await click(cell(0, "display").querySelector("button"));
  const dense = await vi.waitFor(() => {
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    const found = options.find((option) => option.textContent === "dense");
    expect(found).toBeDefined();
    return found!;
  });
  act(() => dense.focus());
  await press(dense, "Enter");
  await vi.waitFor(() => expect(cell(0, "display").textContent).toBe("dense"));
  await vi.waitFor(() => expect(saved(0).base.display).toBe("dense"));
});

it("leaves a track's type as it was when its file's host never answers", async () => {
  server.files.set(`${host}/peaks.bb`, "silent");
  await openCollection([regions("peaks")]);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await chooseInCell(0, "type", "cCREs");
  await vi.waitFor(() => expect(titles()).toEqual(["peaksChecking…"]));
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  await vi.waitFor(() => expect(titles()).toEqual(["peaksType not changed"]));
  expect(saved(0)).toEqual(regions("peaks"));
});

it("says a track's type didn't change when making the new track fails after its file is checked", async () => {
  server.files.set(`${host}/peaks.bb`, bigBedWithColumns(10, 9));
  await openCollection([regions("peaks")]);
  vi.spyOn(trackModule("ccre-bigbed")!, "create").mockImplementation(() => {
    throw new Error("No such track");
  });
  await chooseInCell(0, "type", "cCREs");
  await vi.waitFor(() => expect(titles()).toEqual(["peaksType not changed"]));
  await openPanel(0);
  expect(panel().querySelector('[role="alert"]')?.textContent).toContain("No such track");
  await click(button("Revert", panel()));
  expect(titles()).toEqual(["peaks"]);
  expect(server.trackEdits).toEqual([]);
});

it("moves and copies no track while its type was refused", async () => {
  server.files.set(`${host}/peaks.bb`, bigBedWithColumns(10, 9));
  await openCollection([regions("peaks"), signal("liver")], "Heart study");
  await chooseInCell(0, "type", "Genes (bigGenePred)");
  await vi.waitFor(() => expect(titles()[0]).toBe("peaksType not changed"));

  for (const [transfer, done] of [
    ["Move to collection", "moved"],
    ["Copy to collection", "copied"],
  ]) {
    await select(0);
    await click(button(transfer));
    await vi.waitFor(() => expect(menuItem("Heart study")).toBeDefined());
    await click(menuItem("Heart study"));
    await vi.waitFor(() =>
      expect(text()).toContain(
        `peaks has a change that isn’t saved, so nothing was ${done}. Try again or revert it first.`,
      ),
    );
  }
  expect(titles()).toEqual(["peaksType not changed", "liver"]);
  expect(server.collections[1].tracks).toEqual([]);
});

it("keeps an edit the server refuses on its row, to try again or revert, and warns before leaving", async () => {
  await openCollection([signal("liver"), signal("lung")]);
  const leaving = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(leaving()).toBe(false);
  server.refuseTrackEdits = "Your collections are full.";
  await editCell(0, "title", "Liver ATAC");
  await editCell(1, "title", "Lung ATAC");
  await vi.waitFor(() => expect(titles()).toEqual(["Liver ATACNot saved", "Lung ATACNot saved"]));
  expect(unsaved()?.textContent).toContain("2 tracks have changes that aren’t saved.");
  expect(leaving()).toBe(true);
  expect(saved(0).base.title).toBe("liver");

  // One goes back from its own panel; the other saves once it can.
  await openPanel(1);
  expect(panel().textContent).toContain("Your collections are full.");
  await click(button("Revert", panel()));
  expect(titles()).toEqual(["Liver ATACNot saved", "lung"]);
  server.refuseTrackEdits = undefined;
  await click(button("Try again", unsaved()));
  await vi.waitFor(() => expect(titles()).toEqual(["Liver ATAC", "lung"]));
  expect(saved(0).base.title).toBe("Liver ATAC");
  expect(leaving()).toBe(false);
});

it("offers field changes in a metadata column's menu alone, with no empty section in the others", async () => {
  await openCollection([signal("liver", { Assay: "ATAC" })]);
  // Each menu's items, with a line for each divider between its sections.
  const menuOf = async (column: string) => {
    await click(button(`${column} column menu`));
    const list = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[role="menu"]');
      expect(found).not.toBeNull();
      return found!;
    });
    const items = [...list.children].map((each) => (each.matches("hr") ? "—" : each.textContent));
    await click(button(`${column} column menu`));
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    return items;
  };
  expect((await menuOf("Display")).slice(0, 4)).toEqual([
    "Sort by ASC",
    "Sort by DESC",
    "—",
    "Filter",
  ]);
  expect((await menuOf("Assay")).slice(0, 7)).toEqual([
    "Sort by ASC",
    "Sort by DESC",
    "—",
    "Rename field",
    "Remove field",
    "—",
    "Filter",
  ]);
});

it("adds, sets, renames, and removes metadata fields across a collection", async () => {
  await openCollection([
    signal("liver", { Assay: "ATAC", Tissue: "Liver" }),
    signal("lung", { Assay: "ATAC" }),
    signal("heart"),
  ]);
  // A search hides tracks, and a field still changes on all of them.
  await enter(document.querySelector<HTMLInputElement>('input[placeholder="Search"]')!, "liver");
  await vi.waitFor(() => expect(titles()).toEqual(["liver"]));

  await chooseFromColumnMenu("Assay", "Rename field");
  const rename = await vi.waitFor(() => {
    const form = document.querySelector<HTMLElement>('form[aria-label="Rename Assay"]');
    expect(form).not.toBeNull();
    return form!;
  });
  await enter(field(rename, "Field name"), "Tissue");
  await click(button("Rename", rename));
  expect(rename.textContent).toContain("There's already a field named Tissue.");
  await enter(field(rename, "Field name"), "Method");
  await click(button("Rename", rename));
  await vi.waitFor(() => expect(text()).toContain("Saved 2 tracks"));
  expect([saved(0), saved(1), saved(2)].map(({ metadata }) => metadata)).toEqual([
    { Method: "ATAC", Tissue: "Liver" },
    { Method: "ATAC" },
    undefined,
  ]);

  await chooseFromColumnMenu("Method", "Remove field");
  await vi.waitFor(() => expect(saved(1)).toEqual(signal("lung")));
  expect(saved(0).metadata).toEqual({ Tissue: "Liver" });

  // An added field shows a column to fill in before any track has a value.
  await click(button("Add a field"));
  const add = document.querySelector<HTMLElement>('form[aria-label="Add a field"]')!;
  await enter(field(add, "Field name"), "Donor");
  await click(button("Add field", add));
  expect(headers()).toContain("Donor");
  await editCell(0, "metadata:Donor", "D1");
  await vi.waitFor(() => expect(saved(0).metadata).toEqual({ Tissue: "Liver", Donor: "D1" }));
});

it("saves metadata typed in a row's panel once its field is left, and keeps the row in its search", async () => {
  await openCollection([signal("liver", { Tissue: "Liver" }), signal("lung", { Tissue: "Lung" })]);
  await enter(document.querySelector<HTMLInputElement>('input[placeholder="Search"]')!, "liver");
  await vi.waitFor(() => expect(titles()).toEqual(["liver"]));
  await openPanel(0);
  const value = field(panel().querySelector('fieldset[aria-label="Field 1"]')!, "Value");
  await enter(value, "Hepatic");
  expect(cell(0, "metadata:Tissue").textContent).toBe("Liver");
  await leave(value);
  expect(cell(0, "metadata:Tissue").textContent).toBe("Hepatic");
  await vi.waitFor(() => expect(saved(0).metadata).toEqual({ Tissue: "Hepatic" }));

  // Neither its name nor its values say liver now, but it stays until another search.
  const title = field(panel(), "Title");
  await enter(title, "Hepatocytes");
  await press(title, "Enter");
  await vi.waitFor(() => expect(saved(0).base.title).toBe("Hepatocytes"));
  expect(titles()).toEqual(["Hepatocytes"]);
  await enter(document.querySelector<HTMLInputElement>('input[placeholder="Search"]')!, "lung");
  await vi.waitFor(() => expect(titles()).toEqual(["lung"]));
});

it("saves a new URL only once its file is checked", async () => {
  server.files.set(`${host}/missing.bw`, 404);
  server.files.set(`${host}/found.bw`, trackFiles.bigWig);
  await openCollection([signal("liver")]);
  await openPanel(0);
  await enter(field(panel(), "URL"), `${host}/missing.bw`);
  await press(field(panel(), "URL"), "Enter");
  await vi.waitFor(() => expect(button("Check again", panel())).toBeDefined());
  expect(server.trackEdits).toEqual([]);
  await enter(field(panel(), "URL"), `${host}/found.bw`);
  await press(field(panel(), "URL"), "Enter");
  await vi.waitFor(() => expect(saved(0).config.url).toBe(`${host}/found.bw`));
});

const handles = () => document.querySelectorAll('[title="Drag to reorder"]').length;
const savedTitles = () => server.collections[0].tracks.map(({ entry }) => entry.base.title);
async function chooseFromRowMenu(title: string, item: string) {
  await click(button(`Actions for track ${title}`));
  await vi.waitFor(() => expect(menuItem(item)).toBeDefined());
  await click(menuItem(item));
}

it("makes the table's sort the collection's order, once it shows every track, with one Undo", async () => {
  await openCollection([signal("liver"), signal("heart"), regions("peaks"), signal("lung")]);
  const saveOrder = () => button("Save as collection order");
  expect(saveOrder()).toBeUndefined();
  expect(handles()).toBe(4);

  await chooseFromColumnMenu("Name", "Sort by ASC");
  await vi.waitFor(() => expect(titles()).toEqual(["heart", "liver", "lung", "peaks"]));
  // A dragged row would go back to its place in the sort.
  expect(handles()).toBe(0);

  const search = document.querySelector<HTMLInputElement>('input[placeholder="Search"]')!;
  await enter(search, "lung");
  await vi.waitFor(() => expect(titles()).toEqual(["lung"]));
  expect(saveOrder()?.disabled).toBe(true);
  await enter(search, "");
  await vi.waitFor(() => expect(titles()).toHaveLength(4));

  await click(saveOrder());
  await vi.waitFor(() => expect(text()).toContain("Saved the order of Liver study"));
  expect(savedTitles()).toEqual(["heart", "liver", "lung", "peaks"]);
  expect(titles()).toEqual(["heart", "liver", "lung", "peaks"]);
  expect(saveOrder()).toBeUndefined();
  expect(handles()).toBe(4);

  await click(button("Undo"));
  await vi.waitFor(() => expect(titles()).toEqual(["liver", "heart", "peaks", "lung"]));
  expect(savedTitles()).toEqual(["liver", "heart", "peaks", "lung"]);
});

it("saves the order of a grouped table, group by group", async () => {
  await openCollection([
    signal("liver", { Assay: "DNase" }),
    signal("heart", { Assay: "ATAC" }),
    signal("lung", { Assay: "DNase" }),
  ]);
  await chooseFromColumnMenu("Assay", "Group by Assay");
  await vi.waitFor(() => expect(text()).toContain("DNase (2)"));
  await chooseFromColumnMenu("Name", "Sort by DESC");
  await vi.waitFor(() => expect(button("Save as collection order")).toBeDefined());
  await click(button("Save as collection order"));
  await vi.waitFor(() => expect(text()).toContain("Saved the order of Liver study"));
  expect(savedTitles()).toEqual(["lung", "liver", "heart"]);
});

it("moves a track to the top or bottom from its menu, even while a search hides others", async () => {
  await openCollection([signal("liver"), signal("heart"), regions("peaks")]);
  await chooseFromRowMenu("liver", "Move to bottom");
  await vi.waitFor(() => expect(text()).toContain("Moved liver to the bottom"));
  expect(savedTitles()).toEqual(["heart", "peaks", "liver"]);

  await enter(document.querySelector<HTMLInputElement>('input[placeholder="Search"]')!, "peaks");
  await vi.waitFor(() => expect(titles()).toEqual(["peaks"]));
  expect(handles()).toBe(0);
  await chooseFromRowMenu("peaks", "Move to top");
  await vi.waitFor(() => expect(savedTitles()).toEqual(["peaks", "heart", "liver"]));

  await click(button("Actions for track peaks"));
  await vi.waitFor(() => expect(menuItem("Move to top")).toBeDefined());
  expect(menuItem("Move to top")!.getAttribute("aria-disabled")).toBe("true");
});

it("drags a row, or every selected one, to where it's dropped, unless Escape ends the drag", async () => {
  await openCollection(["A", "B", "C", "D", "E"].map((title) => signal(title)));
  // jsdom lays nothing out: rows of 50 px, in order, below 50 px of column headers.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const index = rows().indexOf(this as HTMLElement);
    if (index !== -1) return new DOMRect(0, 50 + index * 50, 1000, 50);
    return this.matches(".MuiDataGrid-columnHeaders")
      ? new DOMRect(0, 0, 1000, 50)
      : new DOMRect(0, 0, 1000, 600);
  });
  const pointer = (target: EventTarget, type: string, clientY = 0) =>
    act(async () => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: 10, clientY });
      Object.defineProperty(event, "pointerId", { value: 1 });
      target.dispatchEvent(event);
    });
  const grab = (index: number, clientY?: number) =>
    pointer(rows()[index].querySelector('[title="Drag to reorder"]')!, "pointerdown", clientY);

  // Over the upper half of D, which is before it.
  await grab(0);
  await pointer(window, "pointermove", 205);
  await pointer(window, "pointerup", 205);
  await vi.waitFor(() => expect(savedTitles()).toEqual(["B", "C", "A", "D", "E"]));
  expect(titles()).toEqual(["B", "C", "A", "D", "E"]);

  // Selected rows go together, in the collection's order, wherever the drag starts.
  await select(3);
  await select(0);
  await grab(3);
  await pointer(window, "pointermove", 590);
  expect(text()).toContain("2 tracks");
  await pointer(window, "pointerup", 590);
  await vi.waitFor(() => expect(savedTitles()).toEqual(["C", "A", "E", "B", "D"]));

  await grab(0);
  await pointer(window, "pointermove", 590);
  await press(document.body, "Escape");
  await pointer(window, "pointerup", 590);
  expect(titles()).toEqual(["C", "A", "E", "B", "D"]);

  // A click that slips a little isn't a drag, which would bring the selected rows together.
  await select(0);
  await grab(4, 275);
  await pointer(window, "pointermove", 278);
  expect(text()).not.toContain("3 tracks");
  await pointer(window, "pointerup", 278);
  expect(titles()).toEqual(["C", "A", "E", "B", "D"]);
});
