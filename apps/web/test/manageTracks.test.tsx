// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let server: SessionServer;
let id: string;

beforeEach(() => {
  server = installSessionServer();
  server.remoteControl.set("user_alice", false);
  id = server.add("Session", snapshot(createStores("hg38")!));
  route.reset(`/browser/${id}`);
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const saved = () => server.stored.get(id)!.snapshot;
const savedTitles = () => saved().tracks.map(({ base }) => base.title);
const panel = () => document.querySelector('#right-panel [role="tabpanel"]:not([inert])')!;
const list = () => panel().querySelector('[aria-label="Session tracks"]');
/** Each row's title, with a set's tracks under its name. */
const rows = () =>
  [...(list()?.children ?? [])].map((item) => {
    const header = item.querySelector(":scope > div > button[aria-expanded]");
    const title = (row: Element) => row.querySelector(".MuiListItemText-primary")?.textContent;
    return header
      ? [header.textContent, ...[...(item.querySelector("ul")?.children ?? [])].map(title)]
      : title(item);
  });
/** A button in the shown tab, not the browser's, which names some the same. */
const button = (label: string) =>
  panel().querySelector<HTMLElement>(`button[aria-label="${label}"]`);
const withText = (selector: string, content: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) => element.textContent?.trim() === content,
  );

async function click(element: Element | null | undefined) {
  await act(async () => (element as HTMLElement).click());
}

async function open() {
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(withText("button", "Manage tracks")).toBeTruthy());
  await click(withText("button", "Manage tracks"));
  await vi.waitFor(() => expect(list()).not.toBeNull());
}

it("lists the session's tracks, groups them in a new set, and saves it", async () => {
  await open();
  expect(rows()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]);
  expect(panel().textContent).toContain("Pinned");

  await click(button("New track set"));
  const form = () => panel().querySelector<HTMLFormElement>('form[aria-label="New track set"]')!;
  const check = (title: string) =>
    [...form().querySelectorAll("label")]
      .find((label) => label.textContent === title)!
      .querySelector("input")!;
  // A set of one groups nothing.
  await click(check("GENCODE 50 basic"));
  await click(withText("button", "Create set"));
  expect(form().textContent).toContain("Choose at least 2 tracks for the set.");
  await click(check("Human cCREs"));
  await click(withText("button", "Create set"));
  expect(panel().querySelector('form[aria-label="New track set"]')).toBeNull();
  // The set's header reads its name, then its count.
  expect(rows()).toEqual(["Coordinates", ["Track set 12", "GENCODE 50 basic", "Human cCREs"]]);
  await vi.waitFor(() =>
    expect(saved().trackSets).toEqual([
      expect.objectContaining({ title: "Track set 1", trackIds: ["genes", "ccres"] }),
    ]),
  );

  // Collapsing the set hides its tracks; taking one out ungroups a set of two.
  await click(withText(`#right-panel button[aria-expanded="true"]`, "Track set 12"));
  expect(rows()).toEqual(["Coordinates", ["Track set 12"]]);
  await click(withText(`#right-panel button[aria-expanded="false"]`, "Track set 12"));
  await click(button("Actions for track Human cCREs"));
  await click(withText('[role="menuitem"]', "Take out of set"));
  expect(rows()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]);
  await vi.waitFor(() => expect(saved().trackSets ?? []).toEqual([]));
});

it("hides a track and removes it from the session, which Undo puts back", async () => {
  await open();
  await click(button("Hide Human cCREs"));
  expect(button("Show Human cCREs")).not.toBeNull();
  await vi.waitFor(() => expect(saved().hiddenTrackIds).toEqual(["ccres"]));

  await click(button("Actions for track GENCODE 50 basic"));
  await click(withText('[role="menuitem"]', "Remove from session"));
  expect(rows()).toEqual(["Coordinates", "Human cCREs"]);
  await vi.waitFor(() => expect(savedTitles()).toEqual(["Coordinates", "Human cCREs"]));
  expect(document.body.textContent).toContain("Removed “GENCODE 50 basic” from the session.");

  await click(withText("button", "Undo"));
  expect(rows()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]);
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]),
  );
});

it("opens a track's settings from its row, and offers no way to remove every track", async () => {
  await open();
  await click(
    [...list()!.querySelectorAll(".MuiListItemButton-root")].find(
      (row) => row.textContent === "GENCODE 50 basic",
    ),
  );
  await vi.waitFor(() =>
    expect(withText('#right-panel [role="tab"]', "GENCODE 50 basic")).toBeTruthy(),
  );
  // It opens beside Manage tracks, which keeps itself rather than giving the settings its place.
  expect(withText('#right-panel [role="tab"]', "Manage tracks")).toBeTruthy();

  await click(withText('#right-panel [role="tab"]', "Manage tracks"));
  // One click shouldn't take the ruler and every other track with it.
  expect(withText("#right-panel button", "Remove all tracks")).toBeUndefined();
});

it("pins a track, and a track in a set with its whole set", async () => {
  await open();
  await click(button("Pin Human cCREs"));
  expect(button("Unpin Human cCREs")).not.toBeNull();
  await vi.waitFor(() => expect(saved().pinnedTrackIds).toContain("ccres"));
  await click(button("Unpin Human cCREs"));
  await vi.waitFor(() => expect(saved().pinnedTrackIds).not.toContain("ccres"));

  await click(button("New track set"));
  const form = panel().querySelector<HTMLFormElement>('form[aria-label="New track set"]')!;
  for (const label of form.querySelectorAll("label"))
    if (label.textContent === "GENCODE 50 basic" || label.textContent === "Human cCREs")
      await click(label.querySelector("input"));
  await click(withText("button", "Create set"));
  await click(button("Pin GENCODE 50 basic with its track set"));
  expect(button("Unpin track set Track set 1")).not.toBeNull();
  expect(button("Unpin Human cCREs with its track set")).not.toBeNull();
  await vi.waitFor(() =>
    expect(saved().pinnedTrackIds).toEqual(expect.arrayContaining(["genes", "ccres"])),
  );

  // A track in a pinned set stays in it until the set is unpinned.
  await click(button("Actions for track Human cCREs"));
  for (const item of ["Move to set", "Take out of set"])
    expect(withText('[role="menuitem"]', item)?.getAttribute("aria-disabled")).toBe("true");
});

it("keeps an unapplied sort while another form opens", async () => {
  await open();
  const preview = () => panel().querySelector('[aria-label="Track order preview"]');
  await click(button("Sort tracks"));
  const picker = panel().querySelector<HTMLInputElement>('input[role="combobox"]')!;
  await act(async () => {
    picker.focus();
    picker.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  });
  await click(document.querySelector('[role="option"]'));
  expect(preview()).not.toBeNull();

  await click(button("New track set"));
  expect(preview()?.closest("[hidden]")).not.toBeNull();
  await click(button("Sort tracks"));
  expect(preview()).not.toBeNull();
  expect(preview()?.closest("[hidden]")).toBeNull();
});

it("moves a track or set a place with Alt+Shift+Arrow keys, keeping focus on it", async () => {
  await open();
  const row = (id: string) => panel().querySelector<HTMLElement>(`[data-drag-track="${id}"]`)!;
  // The panel's own, not dnd-kit's, which speaks only for pointer drags.
  const status = () =>
    [...panel().querySelectorAll('[role="status"]')].find(({ textContent }) => textContent)
      ?.textContent;
  const press = async (element: HTMLElement, key: string) =>
    act(async () => {
      element.focus();
      element.dispatchEvent(
        new KeyboardEvent("keydown", { key, altKey: true, shiftKey: true, bubbles: true }),
      );
    });

  // The pinned ruler doesn't move, and nothing goes above it.
  expect(row("ruler").getAttribute("aria-keyshortcuts")).toBeNull();
  expect(row("genes").getAttribute("aria-keyshortcuts")).toBe(
    "Alt+Shift+ArrowUp Alt+Shift+ArrowDown",
  );
  await press(row("genes"), "ArrowUp");
  expect(rows()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]);

  await press(row("genes"), "ArrowDown");
  expect(rows()).toEqual(["Coordinates", "Human cCREs", "GENCODE 50 basic"]);
  expect(document.activeElement).toBe(row("genes"));
  expect(status()).toBe("Moved GENCODE 50 basic to place 3 of 3.");
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual(["Coordinates", "Human cCREs", "GENCODE 50 basic"]),
  );

  // In a set, a track moves among the set's tracks, and the set moves as a whole.
  await click(button("New track set"));
  const form = panel().querySelector<HTMLFormElement>('form[aria-label="New track set"]')!;
  for (const label of form.querySelectorAll("label"))
    if (label.textContent === "GENCODE 50 basic" || label.textContent === "Human cCREs")
      await click(label.querySelector("input"));
  await click(withText("button", "Create set"));
  await press(row("genes"), "ArrowUp");
  expect(rows()).toEqual(["Coordinates", ["Track set 12", "GENCODE 50 basic", "Human cCREs"]]);
  expect(document.activeElement).toBe(row("genes"));
  expect(status()).toBe("Moved GENCODE 50 basic to place 1 of 2 in track set Track set 1.");
  await press(row("genes"), "ArrowUp");
  expect(rows()).toEqual(["Coordinates", ["Track set 12", "GENCODE 50 basic", "Human cCREs"]]);
  const header = panel().querySelector<HTMLElement>("[data-drag-set]")!;
  await press(header, "ArrowUp");
  expect(rows()).toEqual(["Coordinates", ["Track set 12", "GENCODE 50 basic", "Human cCREs"]]);
});

it("keeps focus on a track's actions as it moves, and on a neighbor's as rows go", async () => {
  await open();
  await click(button("Actions for track GENCODE 50 basic"));
  await click(withText('[role="menuitem"]', "New set with this track"));
  const form = panel().querySelector<HTMLFormElement>('form[aria-label="New track set"]')!;
  await click(
    [...form.querySelectorAll("label")]
      .find((label) => label.textContent === "Human cCREs")!
      .querySelector("input"),
  );
  await click(withText("button", "Create set"));
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(button("Actions for track GENCODE 50 basic")),
  );

  await click(button("Actions for track set Track set 1"));
  await click(withText('[role="menuitem"]', "Remove set and its tracks"));
  await click(withText('[role="dialog"] button', "Remove set and tracks"));
  expect(rows()).toEqual(["Coordinates"]);
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(button("Actions for track Coordinates")),
  );
});
