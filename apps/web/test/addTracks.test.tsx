// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, WorkspaceApp } from "./workspaceApp";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { CollectionsProvider, CollectionsScope } from "../features/collections/CollectionsProvider";
import { AddTracksDialog } from "../features/collections/components/AddTracksDialog";
import * as sessionLoading from "../features/collections/loadTracks";
import type { Collection } from "../features/collections/schema";
import { snapshot } from "../features/sessions/storeSnapshot";
import { click, enter, field, leave, waitForUi } from "./domInput";
import { setupCollectionTest } from "./collectionTest";
import type { SessionServer } from "./sessionServer";
import { bigBedWithColumns, hg38TwoBit, trackFiles } from "./trackFiles.mts";

let server: SessionServer;
let render: (content: ReactNode) => void;

beforeEach(() => {
  ({ server, render } = setupCollectionTest());
});

const { bigWig, bed6, twoBit, bam, bai } = trackFiles;
const host = "https://data.example.test";
let id: string;
let startingCount: number;
const savedAdditions = () => server.stored.get(id)!.snapshot.tracks.slice(startingCount);
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const button = (label: string) =>
  [...document.querySelectorAll("button")].find((element) => element.textContent === label);
// MUI's multiline field also renders a hidden copy for measuring.
const pasteBox = () => dialog()!.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden])")!;

/** The table's rows, in order. */
const rows = () => [...dialog()!.querySelectorAll<HTMLElement>('[role="row"][data-id]')];
const cell = (row: Element, field: string) =>
  row.querySelector<HTMLElement>(`[role="gridcell"][data-field="${field}"]`)!;
const column = (field: string) => rows().map((row) => cell(row, field).textContent);
const summary = () => dialog()!.querySelector('[role="status"]')?.textContent;
/** The open row panel; tests open one at a time. */
const panel = () => dialog()!.querySelector<HTMLElement>(".MuiDataGrid-detailPanel")!;

/** The checkbox labeled `label`. */
const checkbox = (label: string) =>
  [...document.querySelectorAll("label")]
    .find((element) => element.textContent === label)!
    .querySelector<HTMLInputElement>('input[type="checkbox"]')!;

/** Chooses `option` in a MUI select's menu. */
async function choose(select: Element, option: string) {
  await act(async () =>
    select.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })),
  );
  await click(
    [...document.querySelectorAll('[role="option"]')].find((item) => item.textContent === option),
  );
}

/** Types into a row's cell, as double-clicking it and pressing Enter does. */
async function editCell(index: number, field: string, value: string) {
  await act(async () =>
    cell(rows()[index], field).dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
  );
  const input = await waitForUi(() => {
    const found = cell(rows()[index], field).querySelector("input");
    expect(found).not.toBeNull();
    return found!;
  });
  await enter(input, value);
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  // The edit can leave the row out of a filter.
  await waitForUi(() =>
    expect(rows()[index] && cell(rows()[index], field).querySelector("input")).toBeFalsy(),
  );
}

/** Pastes text into a column from the first row down. */
async function paste(field: string, text: string) {
  const target = cell(rows()[0], field);
  await click(target);
  await pasteAt(target, text);
}

/**
 * Pastes text with a cell focused. The grid reads a paste from an input it focuses, as a browser
 * fills it from the clipboard.
 */
async function pasteAt(target: HTMLElement, text: string) {
  await act(async () =>
    target.dispatchEvent(
      // The grid tells the shortcut by its key code, which any keyboard layout keeps.
      new KeyboardEvent("keydown", { key: "v", keyCode: 86, ctrlKey: true, bubbles: true }),
    ),
  );
  const input = await waitForUi(() => {
    const active = document.activeElement;
    expect(active).toBeInstanceOf(HTMLInputElement);
    return active!;
  });
  const event = Object.assign(new Event("paste", { bubbles: true }), {
    clipboardData: { getData: () => text },
  });
  await act(async () => input.dispatchEvent(event));
}

/** Opens a row's panel, which holds its files and every other setting. */
async function openPanel(index: number) {
  await click(rows()[index].querySelector('button[aria-label="Expand"]'));
  await waitForUi(() => expect(panel()).not.toBeNull());
}

/** Chooses a file in the dialog's file input. */
async function upload(name: string, content: string | Uint8Array<ArrayBuffer>) {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const input = dialog()!.querySelector<HTMLInputElement>('input[type="file"]')!;
  // jsdom's File lacks arrayBuffer(), which browsers have.
  const file = Object.assign(new File([bytes], name), { arrayBuffer: async () => bytes.buffer });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

/** Exercise the review grid and check the session's tracks without routing or autosaving. */
async function openReview() {
  const stores = createStores("hg38")!;
  const trackStore = stores.useTrackStore;
  const initial = trackStore.getState().tracks.length;
  const session = {
    trackStore,
    signal: new AbortController().signal,
    locked: false,
    isLocked: () => false,
  };
  await act(async () =>
    render(
      <CollectionsProvider>
        <CollectionsScope assembly="hg38">
          <AddTracksDialog
            open
            onClose={() => render(null)}
            target={{ kind: "session" }}
            session={session}
            offerOpen={false}
          />
        </CollectionsScope>
      </CollectionsProvider>,
    ),
  );
  return () => trackStore.getState().tracks.slice(initial);
}

async function openWorkspace() {
  const initial = snapshot(createStores("hg38")!);
  startingCount = initial.tracks.length;
  id = server.add("Session", initial);
  route.reset(`/browser/${id}`);
  await act(async () => render(<WorkspaceApp />));
}

/** Opens Add custom tracks from the Tracks panel, beside the open session. */
async function openDialog() {
  await openWorkspace();
  await click(
    document.querySelector('nav[aria-label="Workspace"] button[aria-label="Add tracks"]') ??
      undefined,
  );
  const open = await waitForUi(() => {
    const element = button("Add custom tracks");
    expect(element).toBeDefined();
    expect(element).toHaveProperty("disabled", false);
    return element;
  });
  await click(open);
}

/** Pastes text, reviews it, and waits for every row's check. */
async function review(text: string) {
  await enter(pasteBox(), text);
  await click(button("Review"));
  await waitForUi(() => {
    expect(rows().length).toBeGreaterThan(0);
    const actions = [...dialog()!.querySelectorAll("button")].map((action) => action.textContent);
    expect(actions).toContainEqual(expect.stringMatching(/^Continue with \d+ tracks?$/));
  });
}

/** Goes on to where the tracks go, and adds them there. */
async function addReady(continueLabel: string, addLabel: string) {
  await click(button(continueLabel));
  await click(button(addLabel));
  await waitForUi(() => expect(dialog()).toBeNull());
}

it("checks each pasted track at once, keeping rows in place, and adds the ready ones to the session", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/peaks.bb`, bed6);
  server.files.set(`${host}/missing.bw`, 404);
  server.files.set(`${host}/found.bw`, bigWig);
  await openDialog();
  const lines = [
    `${host}/signal.bw`,
    `track type=bigBed 6 name="peaks" bigDataUrl=${host}/peaks.bb color=0,128,0 description="Called peaks" priority=1`,
    `${host}/missing.bw`,
  ];

  // A line that can't become a track stops the review, and the text stays to fix.
  await enter(pasteBox(), [...lines, "chr1 100 200 peak"].join("\n"));
  await click(button("Review"));
  expect(dialog()!.querySelector('[aria-label="Lines that can\'t be added"]')?.textContent).toMatch(
    /^Line 4: /,
  );
  await review(lines.join("\n"));

  // Priority puts the track line first. A row whose file fails stays where it is.
  expect(column("title")).toEqual(["peaks", "signal", "missing"]);
  expect(column("status")).toEqual(["Ready", "Ready", "Can't reach"]);
  expect(summary()).toBe("3 tracks · 2 ready · 1 needs attention");
  expect(column("type")).toEqual(["Regions", "Signal", "Signal"]);
  expect(column("fileType")).toEqual(["BigBed", "BigWig", "BigWig"]);
  expect(column("color")[0]).toBe("#008000");
  expect(column("metadata:Description")).toEqual(["Called peaks", "", ""]);
  // Only the rows that need attention, then all again.
  await click(button("Needs attention only (1)"));
  expect(column("title")).toEqual(["missing"]);
  await click(button("Show all tracks"));

  // A cell edits its track; the bar over the headers edits the selected ones.
  await editCell(1, "title", "My signal");
  await click(rows()[1].querySelector('input[type="checkbox"]'));
  await click(button("Display"));
  await click(
    [...document.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent === "dense",
    ),
  );
  expect(column("display")).toEqual(["dense", "dense", "full"]);
  await click(button("Clear selection"));

  // Fixing the failed row's file in its panel checks it again, and its title follows the file.
  await openPanel(2);
  expect(panel().textContent).toContain("The BigWig file request returned HTTP 404.");
  expect(field(panel(), "URL").getAttribute("aria-invalid")).toBe("true");
  await enter(field(panel(), "URL"), `${host}/found.bw`);
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Ready", "Ready"]));
  expect(column("title")).toEqual(["peaks", "My signal", "found"]);

  // From the Tracks panel, the tracks go to the session; a collection is a choice.
  await click(button("Continue with 3 tracks"));
  expect(checkbox("Add to the current session").checked).toBe(true);
  expect(checkbox("Save to a collection").checked).toBe(false);
  await click(button("Add 3 tracks"));
  await waitForUi(() => expect(dialog()).toBeNull());
  await waitForUi(() => expect(savedAdditions()).toHaveLength(3));
  expect(savedAdditions()).toEqual([
    expect.objectContaining({
      type: "bigbed",
      base: expect.objectContaining({ title: "peaks", color: "#008000", display: "dense" }),
      config: expect.objectContaining({ url: `${host}/peaks.bb`, bedSchema: "bed6" }),
      metadata: { Description: "Called peaks" },
    }),
    expect.objectContaining({
      type: "bigwig",
      base: expect.objectContaining({ title: "My signal", display: "dense" }),
      config: expect.objectContaining({ url: `${host}/signal.bw` }),
    }),
    expect.objectContaining({
      type: "bigwig",
      base: expect.objectContaining({ title: "found" }),
      config: expect.objectContaining({ url: `${host}/found.bw` }),
    }),
  ]);
  expect(server.builtInTitles("customTracks")).toEqual([]);
});

it("adds the ready rows only, leaving out those that need attention", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/missing.bw`, 404);
  await openDialog();
  await review([`${host}/signal.bw`, `${host}/missing.bw`, `${host}/notes.bed`].join("\n"));

  expect(column("status")).toEqual(["Ready", "Can't reach", "Text format"]);
  await click(button("Continue with 1 track"));
  expect(dialog()!.textContent).toContain("2 tracks aren't ready, so they stay out");
  await click(button("Add 1 track"));
  await waitForUi(() => expect(dialog()).toBeNull());
  await waitForUi(() => expect(savedAdditions().map(({ base }) => base.title)).toEqual(["signal"]));
});

it("links a file that only the Library adds to its place there, and keeps it out", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  await openReview();
  const problematic = "https://hgdownload.soe.ucsc.edu/gbdb/hg38/problematic/encBlacklist.bb";
  await review([`${host}/signal.bw`, problematic].join("\n"));

  expect(column("status")).toEqual(["Ready", "In the Library"]);
  expect(button("Continue with 1 track")).toBeDefined();
  await openPanel(1);
  expect(panel().textContent).toContain(
    "Add ENCODE Blacklist V2 from Library → Repeats and Genome Quality → Problematic Regions.",
  );
  const link = [...panel().querySelectorAll("a")].find(
    ({ textContent }) => textContent === "Open ENCODE Blacklist V2 in Library",
  );
  expect(link?.getAttribute("href")).toBe(
    "/collections/library/repeats-genome-quality/problematic",
  );
  expect(link?.target).toBe("_blank");
});

it("edits a cell from its pencil or dropdown, and opens a row's panel from its status or files", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  await openReview();
  await review(`${host}/signal.bw`);
  const [row] = rows();

  // A text cell's pencil starts editing it, as a double click does.
  await click(cell(row, "title").querySelector('button[aria-label="Edit Name of signal"]'));
  const input = await waitForUi(() => {
    const found = cell(rows()[0], "title").querySelector("input");
    expect(found).not.toBeNull();
    return found!;
  });
  await enter(input, "Signal");
  await act(async () =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
  );
  await waitForUi(() => expect(column("title")).toEqual(["Signal"]));
  // An emptied name gives the track its file's name again.
  await editCell(0, "title", "");
  await waitForUi(() => expect(column("title")).toEqual(["signal"]));

  // A list's cell is a dropdown, which opens the list.
  await click(cell(rows()[0], "display").querySelector('[aria-haspopup="listbox"]'));
  await click(
    await waitForUi(() => {
      const option = [...document.querySelectorAll('[role="option"]')].find(
        (item) => item.textContent === "dense",
      );
      expect(option).toBeDefined();
      return option;
    }),
  );
  await waitForUi(() => expect(column("display")).toEqual(["dense"]));

  // The status and files open the row's panel, and a double click's second click leaves it.
  const clicks = async (field: string, detail: number) =>
    act(async () =>
      cell(rows()[0], field).dispatchEvent(new MouseEvent("click", { bubbles: true, detail })),
    );
  await clicks("status", 1);
  await waitForUi(() => expect(panel()).not.toBeNull());
  await clicks("status", 2);
  expect(panel()).not.toBeNull();
  await clicks("source", 1);
  await waitForUi(() => expect(panel()).toBeNull());
});

it("pastes a column copied from a spreadsheet into cells of each kind", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.files.set(`${host}/b.bw`, bigWig);
  await openReview();
  await review(
    [
      `track bigDataUrl=${host}/a.bw description="First"`,
      `track bigDataUrl=${host}/b.bw description="Second"`,
    ].join("\n"),
  );
  await click(dialog()!.querySelector('button[aria-label="Add a field"]'));
  const form = document.querySelector('form[aria-label="Add a field"]')!;
  await enter(field(form, "Field name"), "Treated");
  await choose(form.querySelector('[role="combobox"]')!, "True or false");
  await click(button("Add field"));

  // A category's new values, true or false as spreadsheets write them, and types by name.
  await paste("metadata:Description", "Third\nFourth");
  await waitForUi(() => expect(column("metadata:Description")).toEqual(["Third", "Fourth"]));
  await paste("metadata:Treated", "TRUE\nfalse");
  await waitForUi(() => expect(column("metadata:Treated")).toEqual(["True", "False"]));
  await paste("type", "Dynseq\nbigwig");
  await waitForUi(() => expect(column("type")).toEqual(["Base scores (dynseq)", "Signal"]));

  await click(button("Cancel"));
});

it("fills every selected cell with one pasted value, shading cells only while several are selected", async () => {
  for (const name of ["a", "b", "c"]) server.files.set(`${host}/${name}.bw`, bigWig);
  await openReview();
  await review(
    ["a", "b", "c"]
      .map((name) => `track bigDataUrl=${host}/${name}.bw description="Old ${name}"`)
      .join("\n"),
  );
  const cells = () => rows().map((row) => cell(row, "metadata:Description"));
  const shaded = () => cells().map((each) => getComputedStyle(each).backgroundColor);
  const plain = shaded()[2];
  await click(cells()[0]);
  expect(shaded()).toEqual([plain, plain, plain]);

  await act(async () =>
    cells()[1].dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true })),
  );
  const [first, second, third] = shaded();
  expect([first === plain, second === plain, third === plain]).toEqual([false, false, true]);
  await pasteAt(cells()[1], "New");
  await waitForUi(() => expect(column("metadata:Description")).toEqual(["New", "New", "Old c"]));

  await click(button("Cancel"));
});

it("leaves a number as it is when the text pasted over it isn't one", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.files.set(`${host}/b.bw`, bigWig);
  await openReview();
  const table = [
    ["URL", "Height", "Priority (number)"],
    [`${host}/a.bw`, "50", "1"],
    [`${host}/b.bw`, "60", "2"],
  ];
  await review(table.map((cells) => cells.join("\t")).join("\n"));

  await paste("metadata:Priority", "1,200\n7");
  await waitForUi(() => expect(column("metadata:Priority")).toEqual(["1", "7"]));
  await paste("height", "tall\n70");
  await waitForUi(() => expect(column("height")).toEqual(["50", "70"]));
});

it("edits only the cell changed, leaving a value its column's kind can't read", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  await openReview();
  await review(`URL\tBatch\n${host}/a.bw\tA1`);
  // A field added as numbers, given text in the row's panel.
  await click(dialog()!.querySelector('button[aria-label="Add a field"]'));
  const form = document.querySelector('form[aria-label="Add a field"]')!;
  await enter(field(form, "Field name"), "Lane");
  await choose(form.querySelector('[role="combobox"]')!, "Number");
  await click(button("Add field"));
  await openPanel(0);
  await click(
    [...panel().querySelectorAll("button")].find((each) => /add/i.test(each.textContent)),
  );
  const inputs = [...panel().querySelectorAll<HTMLInputElement>('input[type="text"]')].slice(-2);
  await enter(inputs[0], "Lane");
  await enter(inputs[1], "L1");
  await waitForUi(() => expect(column("metadata:Lane")).toEqual(["L1"]));

  await editCell(0, "title", "Renamed");
  await waitForUi(() => expect(column("title")).toEqual(["Renamed"]));
  expect(column("metadata:Lane")).toEqual(["L1"]);
});

it("keeps a row that needs attention in the filtered table while it's fixed", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/missing.bw`, 404);
  await openReview();
  await review(`${host}/signal.bw\n${host}/missing.bw`);
  await click(button("Needs attention only (1)"));
  await openPanel(0);

  // Checking, and then ready, it stays, with its panel open.
  await enter(field(panel(), "URL"), `${host}/signal.bw`);
  expect(column("status")).toEqual(["Checking…"]);
  expect(panel()).not.toBeNull();
  await waitForUi(() => expect(column("status")).toEqual(["Ready"]));
  expect(field(panel(), "URL").value).toBe(`${host}/signal.bw`);
  await click(button("Show all tracks"));
  expect(column("status")).toEqual(["Ready", "Ready"]);
  expect(button("Show all tracks")).toBeUndefined();
});

it("goes on without a track whose host never answers, which can be checked again", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/stuck.bw`, "silent");
  await openReview();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await enter(pasteBox(), `${host}/signal.bw\n${host}/stuck.bw`);
  await click(button("Review"));
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Checking…"]));
  expect(button("Checking files…")?.disabled).toBe(true);
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(column("status")).toEqual(["Ready", "Can't reach"]);
  expect(button("Continue with 1 track")?.disabled).toBe(false);

  await openPanel(1);
  expect(panel().textContent).toContain("took longer than 30 seconds");
  server.files.set(`${host}/stuck.bw`, bigWig);
  await click(button("Check again"));
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Ready"]));
});

it("holds back a row whose metadata isn't finished, keeping what was typed", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  const added = await openReview();
  await review(`URL\tBatch\n${host}/a.bw\tA1`);
  const inputs = () => [...panel().querySelectorAll<HTMLInputElement>('input[type="text"]')];
  await openPanel(0);
  await click(
    [...panel().querySelectorAll("button")].find(({ textContent }) => textContent === "Add field"),
  );
  // A blank field isn't a problem until it's named.
  expect(column("status")).toEqual(["Ready"]);
  await enter(inputs().at(-2)!, "Lane");
  expect(column("status")).toEqual(["Check fields"]);
  expect(button("Continue with 0 tracks")).toHaveProperty("disabled", true);

  // Closing the panel, or editing another field in its cell, keeps the unfinished one.
  await click(rows()[0].querySelector('button[aria-label="Collapse"]'));
  await waitForUi(() => expect(panel()).toBeNull());
  await editCell(0, "metadata:Batch", "B2");
  await waitForUi(() => expect(column("metadata:Batch")).toEqual(["B2"]));
  expect(column("status")).toEqual(["Check fields"]);
  await openPanel(0);
  expect(inputs().map(({ value }) => value)).toEqual(expect.arrayContaining(["B2", "Lane"]));
  await enter(inputs().at(-1)!, "L1");
  expect(column("status")).toEqual(["Ready"]);

  await addReady("Continue with 1 track", "Add 1 track");
  expect(added()).toHaveLength(1);
  expect(added()[0].metadata).toEqual({ Batch: "B2", Lane: "L1" });
});

it("refuses more tracks than a collection takes at once", async () => {
  await openReview();
  const urls = Array.from({ length: 201 }, (_, index) => `${host}/${index}.bw`);
  await enter(pasteBox(), urls.join("\n"));
  await click(button("Review"));
  expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain(
    "At most 200 tracks can be reviewed at once, and this has 201.",
  );
  expect(pasteBox().value).toBe(urls.join("\n"));
});

it("tries colors with the arrow keys, and closes the swatches once one is chosen", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  await openReview();
  await review(`track bigDataUrl=${host}/signal.bw color=0,128,0`);
  await click(cell(rows()[0], "color").querySelector("button"));
  const swatches = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
  const colors = () => column("color")[0];
  // It opens on a swatch, so the arrow keys work at once.
  expect(document.activeElement).toBe(swatches[0]);
  const seen = new Set([colors()]);
  for (const next of [1, 2, 3]) {
    await act(async () =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(swatches[next]);
    expect(swatches[next].getAttribute("aria-checked")).toBe("true");
    seen.add(colors());
  }
  expect(seen.size).toBe(4);
  await click(swatches[5]);
  await waitForUi(() => expect(document.querySelector('[role="radio"]')).toBeNull());
  expect(seen).not.toContain(colors());
});

it("keeps a filtered column's filter when an edit makes its values another kind", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.files.set(`${host}/b.bw`, bigWig);
  await openReview();
  await review(`URL\tTissue\n${host}/a.bw\tLiver\n${host}/b.bw\tLung`);
  await click(
    document
      .querySelector('[role="columnheader"][data-field="metadata:Tissue"]')!
      .querySelector("button.MuiDataGrid-menuIconButton"),
  );
  await click(
    [...document.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent === "Filter",
    ),
  );
  const filters = await waitForUi(() => {
    const found = document.querySelector(".MuiDataGrid-filterForm");
    expect(found).not.toBeNull();
    return found!;
  });
  await choose(filters.querySelectorAll('[role="combobox"]')[3], "Liver");
  await waitForUi(() => expect(column("title")).toEqual(["a"]));

  // Too long to list as a category, whose filter free text doesn't have.
  await editCell(0, "metadata:Tissue", "Liver, ".repeat(10).trim());
  await waitForUi(() => expect(column("title")).toEqual([]));
  expect(summary()).toBe("2 tracks · 2 ready");
});

it("sets track heights in cells or together, as each type takes them", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/peaks.bb`, bed6);
  server.files.set(`${host}/reads.bam`, bam);
  server.files.set(`${host}/reads.bam.bai`, bai);
  const added = await openReview();
  await review([`${host}/signal.bw`, `${host}/peaks.bb`, `${host}/reads.bam`].join("\n"));

  // Each type's own height; BAM sizes itself from its sections, so its cell doesn't edit.
  expect(column("height")).toEqual(["80", "12", "—"]);
  expect(cell(rows()[2], "height").querySelector(".track-table-edit")).toBeNull();
  await act(async () =>
    cell(rows()[2], "height").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
  );
  expect(cell(rows()[2], "height").querySelector("input")).toBeNull();

  // A height too short for its type needs attention; emptied, it's the type's again.
  await editCell(0, "height", "10");
  await waitForUi(() => expect(column("status")[0]).toBe("Too short"));
  await editCell(0, "height", "");
  await waitForUi(() => expect(column("height")[0]).toBe("80"));
  expect(column("status")[0]).toBe("Ready");

  // Together, the least any chosen type takes, leaving out BAM.
  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  await click(button("Height"));
  const form = document.querySelector('form[aria-label="Height of 2 of 3 tracks"]')!;
  await enter(field(form, "Height in pixels"), "10");
  await click(button("Apply"));
  expect(form.textContent).toContain("Enter at least 20 pixels.");
  await enter(field(form, "Height in pixels"), "40");
  await click(button("Apply"));
  await waitForUi(() => expect(column("height")).toEqual(["40", "40", "—"]));
  await click(button("Clear selection"));

  await addReady("Continue with 3 tracks", "Add 3 tracks");
  expect(added()).toHaveLength(3);
  const [signal, peaks, reads] = added();
  expect(signal.base.height).toBe(40);
  // A BigBed keeps its number of rows, so its one row grows with it, as its settings do.
  expect(peaks).toMatchObject({ base: { height: 40 }, config: { rowHeight: 40 } });
  expect(reads.base.height).toBe(14);
});

it("keeps the table open on Escape, so only Cancel throws it away", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  await openDialog();
  const escape = () =>
    act(async () =>
      dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
    );

  // While only text is pasted, Escape closes the dialog as any does.
  await enter(pasteBox(), `${host}/signal.bw`);
  await escape();
  await waitForUi(() => expect(dialog()).toBeNull());

  await click(button("Add custom tracks"));
  await review(`${host}/signal.bw`);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await escape();
  // A closing dialog stays in the page while it fades out.
  await act(async () => vi.advanceTimersByTimeAsync(500));
  expect(dialog()).not.toBeNull();
  expect(column("title")).toEqual(["signal"]);
  await click(button("Cancel"));
  await waitForUi(() => expect(dialog()).toBeNull());
});

it("adds, sets, renames, and removes metadata fields across the rows", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.files.set(`${host}/b.bw`, bigWig);
  const added = await openReview();
  await review(
    [
      `track bigDataUrl=${host}/a.bw description="First"`,
      `track bigDataUrl=${host}/b.bw description="Second"`,
    ].join("\n"),
  );

  // A new field asks how its values are read, and keeps its column while it has none.
  await click(dialog()!.querySelector('button[aria-label="Add a field"]'));
  const form = document.querySelector('form[aria-label="Add a field"]')!;
  await enter(field(form, "Field name"), "Replicate");
  await choose(form.querySelector('[role="combobox"]')!, "Number");
  await click(button("Add field"));
  expect(column("metadata:Replicate")).toEqual(["", ""]);

  // Every selected row takes a value at once, read as the field's kind, from the table's fields.
  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  await click(button("Set field"));
  let setting = document.querySelector('form[aria-label="Set a field on 2 tracks"]')!;
  const fieldMenu = () => setting.querySelector('[role="combobox"]')!;
  await act(async () =>
    fieldMenu().dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })),
  );
  expect([...document.querySelectorAll('[role="option"]')].map((item) => item.textContent)).toEqual(
    ["Description", "Replicate", "New field…"],
  );
  await click(
    [...document.querySelectorAll('[role="option"]')].find(
      (item) => item.textContent === "Replicate",
    ),
  );
  await enter(field(setting, "Value"), "2");
  await click(button("Apply"));
  expect(column("metadata:Replicate")).toEqual(["2", "2"]);

  // Or a new field, named there and read as the kind chosen.
  await click(button("Set field"));
  setting = document.querySelector('form[aria-label="Set a field on 2 tracks"]')!;
  await choose(fieldMenu(), "New field…");
  await enter(field(setting, "Field name"), "Replicate");
  await click(button("Apply"));
  expect(setting.textContent).toContain("There's already a field named Replicate.");
  await enter(field(setting, "Field name"), "Batch");
  await choose(setting.querySelectorAll('[role="combobox"]')[1], "Number");
  await enter(field(setting, "Value"), "7");
  await click(button("Apply"));
  expect(column("metadata:Batch")).toEqual(["7", "7"]);
  // A new field without a value keeps its column, as one added from the header does.
  await click(button("Set field"));
  setting = document.querySelector('form[aria-label="Set a field on 2 tracks"]')!;
  await choose(fieldMenu(), "New field…");
  await enter(field(setting, "Field name"), "Lane");
  await choose(setting.querySelectorAll('[role="combobox"]')[1], "True or false");
  await click(button("Apply"));
  // An empty true or false cell shows a dash, not false.
  expect(column("metadata:Lane")).toEqual(["—", "—"]);
  await click(button("Clear selection"));

  // A cell of any kind empties from its editor, removing the field, and shows it so.
  await editCell(0, "metadata:Replicate", "");
  await waitForUi(() => expect(column("metadata:Replicate")).toEqual(["", "2"]));
  await editCell(1, "metadata:Description", "");
  await waitForUi(() => expect(column("metadata:Description")).toEqual(["First", ""]));
  const chooseIn = async (index: number, name: string, option: string) => {
    await click(cell(rows()[index], `metadata:${name}`).querySelector('[aria-haspopup="listbox"]'));
    await click(
      await waitForUi(() => {
        const found = [...document.querySelectorAll('[role="option"]')].find(
          (item) => item.textContent === option,
        );
        expect(found).toBeDefined();
        return found;
      }),
    );
  };
  await chooseIn(0, "Lane", "True");
  await waitForUi(() => expect(column("metadata:Lane")).toEqual(["True", "—"]));
  await chooseIn(0, "Lane", "No value");
  await waitForUi(() => expect(column("metadata:Lane")).toEqual(["—", "—"]));

  // A field's column menu renames it, or removes it from every track.
  const menuFor = (name: string) =>
    document
      .querySelector(`[role="columnheader"][data-field="metadata:${name}"]`)!
      .querySelector("button.MuiDataGrid-menuIconButton");
  const menuItem = (label: string) =>
    [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === label);
  await click(menuFor("Replicate"));
  await click(menuItem("Rename field"));
  const renaming = document.querySelector('form[aria-label="Rename Replicate"]')!;
  await enter(field(renaming, "Field name"), "Description");
  await click(button("Rename"));
  expect(renaming.textContent).toContain("There's already a field named Description.");
  await enter(field(renaming, "Field name"), "Rep");
  await click(button("Rename"));
  await click(menuFor("Description"));
  await click(menuItem("Remove field"));

  await addReady("Continue with 2 tracks", "Add 2 tracks");
  expect(added()).toHaveLength(2);
  expect(added().map(({ metadata }) => metadata)).toEqual([{ Batch: 7 }, { Rep: 2, Batch: 7 }]);
});

it("reads named files for tracks that read several, and shows each in the row's panel", async () => {
  const channel = (name: string) => `${host}/wgbs/sample.${name}.bw`;
  server.files.set(channel("cpg.plus"), bigWig);
  server.files.set(channel("cpg.minus"), 404);
  server.files.set(`${host}/scores.bw`, bigWig);
  server.files.set(hg38TwoBit, twoBit);
  const added = await openReview();
  await review(
    [
      `track type=methylC name=WGBS cpgPlus=${channel("cpg.plus")} cpgMinus=${channel("cpg.minus")}`,
      `track type=dynseq name=Scores bigDataUrl=${host}/scores.bw`,
    ].join("\n"),
  );

  expect(column("type")).toEqual(["Methylation (methylC)", "Base scores (dynseq)"]);
  expect(column("source")).toEqual(["2 files", `${host}/scores.bw`]);
  expect(column("color")[1]).toBe("#2266aa");
  expect(column("status")).toEqual(["Can't reach", "Ready"]);

  // MethylC's color cell sets a color per channel, staying open to set several.
  const swatch = (channel: string, name: string) =>
    document.querySelector(
      `[role="radiogroup"][aria-label="${channel} color"] [aria-label="${name}"]`,
    );
  await click(
    cell(rows()[0], "color").querySelector('button[aria-label="Channel colors of WGBS"]'),
  );
  await click(swatch("CpG", "Purple"));
  await click(swatch("Depth", "Teal"));
  expect(swatch("CpG", "Purple")?.getAttribute("aria-checked")).toBe("true");
  await act(async () =>
    swatch("CpG", "Purple")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
  await waitForUi(() => expect(swatch("CpG", "Purple")).toBeNull());

  // MethylC's panel has a field for each of its eight files; the one that failed says why.
  await openPanel(0);
  const files = [...panel().querySelectorAll("label")].map(({ textContent }) => textContent);
  expect(files).toEqual(
    expect.arrayContaining(["CpG, plus strand (cpgPlus)", "Depth, minus strand (depthMinus)"]),
  );
  expect(files).not.toContain("URL");
  const minus = field(panel(), "CpG, minus strand (cpgMinus)");
  expect(minus.getAttribute("aria-invalid")).toBe("true");
  await enter(minus, "");
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Ready"]));
  expect(column("source")[0]).toBe(channel("cpg.plus"));

  await addReady("Continue with 2 tracks", "Add 2 tracks");
  expect(added()).toHaveLength(2);
  const [methylC, dynseq] = added();
  expect(methylC).toMatchObject({
    type: "methylc",
    base: { title: "WGBS" },
    config: {
      urls: {
        plusStrand: { cpg: { url: channel("cpg.plus") } },
        minusStrand: { cpg: { url: "" } },
      },
      colors: { cpg: "#7b3fc4", chg: "#ff944d", chh: "#ff00ff", depth: "#21737a" },
    },
  });
  // Dynseq reads the assembly's reference when its request names none.
  expect(dynseq).toMatchObject({
    type: "dynseq",
    config: { url: `${host}/scores.bw`, twoBitUrl: hg38TwoBit },
  });
});

it("leaves Cmd+Z to the field being typed in, so the table shows what gets added", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/found.bw`, bigWig);
  const added = await openReview();
  await review(`${host}/signal.bw`);
  await editCell(0, "title", "My signal");
  /** Presses Cmd+Z, returning whether the grid leaves it to the browser. */
  const undo = async (element: HTMLElement) => {
    const event = new KeyboardEvent("keydown", {
      key: "z",
      // The grid tells its shortcuts by key code.
      keyCode: 90,
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => element.dispatchEvent(event));
    return !event.defaultPrevented;
  };

  // The grid's own undo would show the old name while the track kept the new one.
  expect(await undo(cell(rows()[0], "title"))).toBe(true);

  // The field keeps what's typed, spaces around the URL included. Any other text written to it, even
  // for a moment, would lose what the browser can undo, and move the cursor to the end.
  await openPanel(0);
  const url = field(panel(), "URL");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
      url,
      ` ${host}/found.bw `,
    );
    url.setSelectionRange(3, 3);
    url.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(url.value).toBe(` ${host}/found.bw `);
  expect(url.selectionStart).toBe(3);
  expect(await undo(url)).toBe(true);
  await waitForUi(() => expect(column("status")).toEqual(["Ready"]));
  expect(column("title")).toEqual(["My signal"]);
  expect(column("source")).toEqual([`${host}/found.bw`]);

  await addReady("Continue with 1 track", "Add 1 track");
  expect(added()).toHaveLength(1);
  expect(added()[0]).toMatchObject({
    base: { title: "My signal" },
    config: { url: `${host}/found.bw` },
  });
});

it("changes a type's settings in a row's panel, on every selected row of that type, and keeps them across a type change", async () => {
  server.files.set(`${host}/liver.bw`, bigWig);
  server.files.set(`${host}/lung.bw`, bigWig);
  server.files.set(`${host}/peaks.bb`, bed6);
  server.files.set(`${host}/missing.bw`, 404);
  server.files.set(hg38TwoBit, twoBit);
  const added = await openReview();
  await review(["liver.bw", "lung.bw", "peaks.bb"].map((name) => `${host}/${name}`).join("\n"));
  await openPanel(0);
  // The panel's own fields give the files, so the form leaves them out.
  const labels = () => [...panel().querySelectorAll("label")].map((label) => label.textContent);
  expect(labels().filter((label) => label.includes("URL"))).toEqual(["URL"]);

  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  await click(checkbox("Change all 2 selected tracks of this type"));
  await enter(field(panel(), "Minimum"), "0");
  await enter(field(panel(), "Maximum"), "25");
  await leave(field(panel(), "Maximum"));
  await enter(field(panel(), "Title"), "Liver signal");
  await leave(field(panel(), "Title"));
  await waitForUi(() => expect(column("title")).toEqual(["Liver signal", "lung", "peaks"]));

  // Settings show once the files pass, and are as they were once a failed file is fixed.
  await enter(field(panel(), "URL"), `${host}/missing.bw`);
  await waitForUi(() => expect(column("status")[0]).toBe("Can't reach"));
  expect(labels()).not.toContain("Maximum");
  await enter(field(panel(), "URL"), `${host}/liver.bw`);
  await waitForUi(() => expect(labels()).toContain("Maximum"));
  expect(field(panel(), "Maximum").value).toBe("25");

  // Another type keeps the settings it has too, as this one does when it's changed back.
  await choose(field(panel(), "Track type"), "Base scores (dynseq)");
  await waitForUi(() => expect(column("status")[0]).toBe("Ready"));
  expect(field(panel(), "Maximum").value).toBe("25");
  await choose(field(panel(), "Track type"), "Signal");
  await waitForUi(() => expect(field(panel(), "Maximum").value).toBe("25"));

  await addReady("Continue with 3 tracks", "Add 3 tracks");
  expect(added()).toHaveLength(3);
  const [liver, lung, peaks] = added();
  for (const { config } of [liver, lung])
    expect(config).toMatchObject({ yRange: { min: 0, max: 25 } });
  expect(peaks.config).not.toHaveProperty("yRange");
});

it("offers the types that read the type of file a URL names, or every type when it doesn't say", async () => {
  await openReview();
  await review(
    [
      `${host}/signal.bw`,
      `${host}/peaks.bb`,
      `${host}/reads.bam`,
      `track cpgPlus=${host}/plus.bw`,
      `${host}/download?id=7`,
      `track type=bigWig bigDataUrl=${host}/misnamed.bb`,
    ].join("\n"),
  );
  const bigWigs = ["Signal", "Base scores (dynseq)", "Methylation (methylC)"];
  const bigBeds = ["Regions", "Genes (bigGenePred)", "cCREs"];
  const offered = async (index: number) => {
    const open = cell(rows()[index], "type").querySelector("button");
    if (!open) return cell(rows()[index], "type").textContent;
    await click(open);
    const options = await waitForUi(() => {
      const found = [...document.querySelectorAll('[role="option"]')];
      expect(found.length).toBeGreaterThan(0);
      return found;
    });
    // Closes the list on the type it has, or on the first when it has none.
    await click(
      options.find((option) => option.getAttribute("aria-selected") === "true") ?? options[0],
    );
    return options.map((option) => option.textContent);
  };
  expect(await offered(0)).toEqual(bigWigs);
  expect(await offered(1)).toEqual(bigBeds);
  // One type reads BAM files, so there's nothing to choose.
  expect(await offered(2)).toBe("Alignments");
  expect(await offered(3)).toEqual(bigWigs);
  // Named as another type of file, the track keeps the type it was given.
  expect(await offered(5)).toEqual(["Signal", ...bigBeds]);
  expect(column("fileType").slice(4)).toEqual(["", "BigBed"]);
  expect(await offered(4)).toEqual([...bigWigs, ...bigBeds, "Alignments"]);
});

it("shows a file the row's new type doesn't read, to clear it", async () => {
  server.files.set(`${host}/scores.bw`, bigWig);
  server.files.set(hg38TwoBit, twoBit);
  await openReview();
  await review(`track type=dynseq bigDataUrl=${host}/scores.bw twoBit=${hg38TwoBit}`);
  await openPanel(0);
  await choose(field(panel(), "Track type"), "Signal");
  await waitForUi(() => expect(column("status")).toEqual(["Wrong files"]));
  const reference = field(panel(), "2bit reference (twoBit)");
  expect(reference.getAttribute("aria-invalid")).toBe("true");
  expect(panel().textContent).toContain("The type Signal reads one file");
  await enter(reference, "");
  await waitForUi(() => expect(column("status")).toEqual(["Ready"]));
});

it("says which BED columns a BigBed header chooses and what the color changes, in the row's panel", async () => {
  server.files.set(`${host}/peaks.bb`, bed6);
  server.files.set(`${host}/colored.bb`, bigBedWithColumns(9, 9));
  await openReview();
  await upload("tracks.txt", `${host}/peaks.bb\n${host}/colored.bb\n`);

  // Uploading reviews the file's lines as if they were pasted.
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Ready"]));
  const headerChoice = () => field(panel(), "BED columns").textContent;
  await openPanel(1);
  await waitForUi(() => expect(headerChoice()).toBe("From the file's header: bed9"));
  // A file with its own colors keeps them, so the track color only marks the track.
  expect(panel().textContent).toContain("only in the strip at the track's left edge");
  await choose(field(panel(), "BED columns"), "bed6");
  expect(panel().textContent).toContain("The color fills every feature.");
});

it("adds tracks from pasted spreadsheet cells, numbering rows that can't be added as the spreadsheet does", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/peaks.bb`, bed6);
  await openDialog();
  const cells = (...table: string[][]) => table.map((cells) => cells.join("\t")).join("\n");
  const header = ["URL", "Title", "Visibility", "Replicate (number)", "Treated (true/false)"];
  const signal = [`${host}/signal.bw`, "Signal", "dense", "2", "TRUE"];

  await enter(pasteBox(), cells(header, signal, [`${host}/peaks.bb`, "", "", "two", ""]));
  await click(button("Review"));
  expect(dialog()!.querySelector('[aria-label="Rows that can\'t be added"]')?.textContent).toMatch(
    /^Row 3: Replicate "two" is not a number/,
  );
  await review(cells(header, signal, [`${host}/peaks.bb`, "", "", "", ""]));

  // Empty cells leave the choice to the file; a visibility shows as the type's display.
  expect(column("title")).toEqual(["Signal", "peaks"]);
  expect(column("display")).toEqual(["dense", "dense"]);
  await addReady("Continue with 2 tracks", "Add 2 tracks");
  await waitForUi(() => expect(savedAdditions()).toHaveLength(2));
  // Each metadata column's name gives its values' type.
  expect(savedAdditions()).toEqual([
    expect.objectContaining({
      type: "bigwig",
      base: expect.objectContaining({ title: "Signal", display: "dense" }),
      config: expect.objectContaining({ url: `${host}/signal.bw` }),
      metadata: { Replicate: 2, Treated: true },
    }),
    expect.objectContaining({
      type: "bigbed",
      base: expect.objectContaining({ title: "peaks" }),
      config: expect.objectContaining({ url: `${host}/peaks.bb` }),
    }),
  ]);
});

it("reads an uploaded CSV as a table, and says why a file can't be read", async () => {
  server.files.set(`${host}/peaks.bb`, bed6);
  await openDialog();
  const alert = () => dialog()!.querySelector('[role="alert"]')?.textContent;

  // Excel separates CSV columns with semicolons in some locales, and can save other encodings.
  await upload("tracks.csv", `URL;Title\n${host}/peaks.bb;Peaks\n`);
  expect(alert()).toContain("separates its columns with semicolons");
  // "URL" and a line break, then é as Windows-1252 writes it.
  await upload("tracks.csv", new Uint8Array([0x55, 0x52, 0x4c, 0x0a, 0xe9]));
  expect(alert()).toContain("isn't UTF-8");

  // Excel's CSV UTF-8 starts with a byte order mark, and quotes a cell that holds a comma.
  await upload("tracks.csv", `﻿URL,Title\r\n${host}/peaks.bb,"Peaks, rep 1"\r\n`);
  await waitForUi(() => expect(column("title")).toEqual(["Peaks, rep 1"]));
  // The paste box holds the table as copied cells, to fix and review again.
  await click(button("Back to text"));
  expect(pasteBox().value).toBe(`URL\tTitle\n${host}/peaks.bb\tPeaks, rep 1`);
});

it("reads the first sheet of an uploaded Excel workbook, taking each formula's last result", async () => {
  server.files.set(`${host}/signal.bw`, bigWig);
  server.files.set(`${host}/peaks.bb`, bed6);
  await openDialog();
  await upload("broken.xlsx", "URL\tTitle");
  // The workbook reader loads only when a workbook is chosen.
  await waitForUi(() =>
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain(
      "could not be read as an Excel workbook",
    ),
  );

  const workbook = readFileSync(join(import.meta.dirname, "fixtures/tracks.xlsx"));
  await upload("tracks.xlsx", new Uint8Array(workbook));
  await waitForUi(() => expect(column("status")).toEqual(["Ready", "Ready"]));
  expect(column("title")).toEqual(["Signal", "Peaks"]);
  await addReady("Continue with 2 tracks", "Add 2 tracks");
  await waitForUi(() => expect(savedAdditions()).toHaveLength(2));
  // Number and true/false cells keep their column's type, and a date reads as an ISO date.
  expect(
    savedAdditions().map(({ base, metadata }) => [base.title, base.display, metadata]),
  ).toEqual([
    ["Signal", "dense", { Replicate: 2, Treated: true, Released: "2024-03-20" }],
    // Saved as 0.30000000000000004, as a formula such as =0.1+0.2 leaves it.
    ["Peaks", expect.anything(), { Replicate: 0.3, Treated: false }],
  ]);
});

/** A collection of the signed-in user's, holding tracks of `urls`' BigWig files. */
function collection(
  name: string,
  urls: string[],
  builtIn: Collection["builtIn"] = null,
): Collection {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    assembly: "hg38",
    name,
    builtIn,
    tracks: urls.map((url) => ({
      id: crypto.randomUUID(),
      entry: {
        type: "bigwig",
        base: { title: url, display: "full", height: 80, color: "#2266aa" },
        config: {
          url,
          fillWithZero: false,
          showClampIndicators: true,
          clampIndicatorColor: "#ff0000",
        },
      },
    })),
    createdAt: now,
    updatedAt: now,
  };
}

it("saves to the collection it's opened from, leaving out files it has, and can add to the session too", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.files.set(`${host}/b.bw`, bigWig);
  const study = collection("Liver study", [`${host}/a.bw`]);
  server.collections = [study, collection("My custom tracks", [], "customTracks")];
  await openWorkspace();
  await waitForUi(() => expect(document.querySelector("h1")?.textContent).toBe("Session"));
  await click(document.querySelector('nav a[aria-label="Collections"]'));
  const open = (name: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="treeitem"] .MuiTreeItem-content')].find(
      (item) => item.textContent.startsWith(name),
    );
  await waitForUi(() => expect(open("Liver study")).toBeDefined());
  await click(open("Liver study"));
  await waitForUi(() => expect(button("Add tracks")).toBeDefined());
  await click(button("Add tracks"));

  await review(`${host}/a.bw\n${host}/b.bw`);
  await click(button("Continue with 2 tracks"));
  // The collection on the page, and not the session, until chosen.
  expect(checkbox("Save to a collection").checked).toBe(true);
  expect(checkbox("Add to the current session").checked).toBe(false);
  expect(dialog()!.textContent).toContain("1 already in Liver study is left out there.");
  await click(checkbox("Add to the current session"));
  await click(button("Add 2 tracks"));
  await waitForUi(() => expect(dialog()).toBeNull());

  const saved = () => server.collections.find(({ id }) => id === study.id)!.tracks;
  await waitForUi(() => expect(saved()).toHaveLength(2));
  expect(saved().map(({ entry }) => entry.config)).toEqual([
    expect.objectContaining({ url: `${host}/a.bw` }),
    expect.objectContaining({ url: `${host}/b.bw` }),
  ]);
  await waitForUi(() => expect(savedAdditions().map(({ base }) => base.title)).toEqual(["a", "b"]));
});

it("adds a file given twice as two tracks, to the session and a collection alike", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  await openDialog();
  await review(`${host}/a.bw\n${host}/a.bw`);
  await click(button("Continue with 2 tracks"));
  await click(checkbox("Save to a collection"));
  expect(dialog()!.textContent).not.toContain("left out");
  await click(button("Add 2 tracks"));
  await waitForUi(() => expect(server.builtInTitles("customTracks")).toEqual(["a", "a"]));
  await waitForUi(() => expect(savedAdditions().map(({ base }) => base.title)).toEqual(["a", "a"]));
});

it("saves to a new collection, named in the last step", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  await openDialog();
  await review(`${host}/a.bw`);
  await click(button("Continue with 1 track"));
  await click(checkbox("Add to the current session"));
  await click(checkbox("Save to a collection"));
  await choose(dialog()!.querySelector('[role="combobox"]')!, "New collection…");
  expect(dialog()!.textContent).toContain("Name the new collection.");
  expect(button("Add 1 track")).toHaveProperty("disabled", true);
  await enter(field(dialog()!, "New collection's name"), "Signals");
  await click(button("Add 1 track"));
  await waitForUi(() => expect(dialog()).toBeNull());

  await waitForUi(() =>
    expect(server.ownCollections().map(({ name, tracks }) => [name, tracks.length])).toEqual([
      ["Signals", 1],
    ]),
  );
  // Only the collection was chosen.
  expect(savedAdditions()).toEqual([]);
});

it("chooses My custom tracks once the collections load, as when they're slow", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  server.collections = [collection("Liver study", [])];
  const answer = globalThis.fetch;
  const loading = Promise.withResolvers<void>();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes("/api/collections?")) await loading.promise;
    return answer(input, init);
  });
  await openDialog();
  await review(`${host}/a.bw`);
  await click(button("Continue with 1 track"));
  expect(checkbox("Save to a collection").disabled).toBe(true);

  await act(async () => loading.resolve());
  await waitForUi(() => expect(checkbox("Save to a collection").disabled).toBe(false));
  await click(checkbox("Save to a collection"));
  expect(dialog()!.querySelector('[role="combobox"]')?.textContent).toBe("My custom tracks");
  await click(button("Add 1 track"));
  await waitForUi(() => expect(dialog()).toBeNull());
  expect(server.collections.map(({ name, tracks }) => [name, tracks.length])).toEqual(
    expect.arrayContaining([
      ["Liver study", 0],
      ["My custom tracks", 1],
    ]),
  );
});

it("adds nothing and stays open when the session can't take the tracks after all", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  await openDialog();
  await review(`${host}/a.bw`);
  await click(button("Continue with 1 track"));
  await click(checkbox("Save to a collection"));
  const load = vi
    .spyOn(sessionLoading, "loadTracks")
    .mockReturnValueOnce({ ok: false, code: "TRACK_LIMIT", error: "The session is full." });
  await click(button("Add 1 track"));
  expect(load).toHaveBeenCalledOnce();
  expect(dialog()!.textContent).toContain("so nothing was added");
  expect(server.builtInTitles("customTracks")).toEqual([]);

  // Both choices still stand, so adding again reaches both.
  await click(button("Add 1 track"));
  await waitForUi(() => expect(dialog()).toBeNull());
  await waitForUi(() => expect(server.builtInTitles("customTracks")).toHaveLength(1));
  expect(savedAdditions()).toHaveLength(1);
});

it("saves to the collection again after the session took the tracks but the save failed", async () => {
  server.files.set(`${host}/a.bw`, bigWig);
  await openDialog();
  await review(`${host}/a.bw`);
  await click(button("Continue with 1 track"));
  await click(checkbox("Save to a collection"));
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    (input instanceof Request ? input.url : input.toString()).includes("/tracks")
      ? Promise.reject(new TypeError("Failed to fetch"))
      : answer(input, init),
  );
  await click(button("Add 1 track"));
  await waitForUi(() =>
    expect(dialog()!.textContent).toContain("The session has them; adding again leaves those out."),
  );
  expect(dialog()!.textContent).toContain("The session already shows every one of these files.");

  vi.stubGlobal("fetch", answer);
  await click(button("Add 1 track"));
  await waitForUi(() => expect(dialog()).toBeNull());
  await waitForUi(() => expect(server.builtInTitles("customTracks")).toHaveLength(1));
  expect(savedAdditions()).toHaveLength(1);
});
