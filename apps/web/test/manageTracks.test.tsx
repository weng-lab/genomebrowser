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

  await click(button("Remove GENCODE 50 basic from the session"));
  expect(rows()).toEqual(["Coordinates", "Human cCREs"]);
  await vi.waitFor(() => expect(savedTitles()).toEqual(["Coordinates", "Human cCREs"]));
  expect(document.body.textContent).toContain("Removed “GENCODE 50 basic” from the session.");

  await click(withText("button", "Undo"));
  expect(rows()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]);
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual(["Coordinates", "GENCODE 50 basic", "Human cCREs"]),
  );
});

it("removes every track after asking, and opens a track's settings from its row", async () => {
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
  await click(withText("button", "Remove all tracks"));
  await click(withText('[role="dialog"] button', "Remove all"));
  await vi.waitFor(() => expect(saved().tracks).toEqual([]));
  expect(panel().textContent).toContain("No tracks in this session");
  await click(withText("button", "Undo"));
  await vi.waitFor(() => expect(savedTitles()).toHaveLength(3));
});
