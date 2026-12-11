// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer } from "./sessionServer";
import type { SessionServer } from "./sessionServer";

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

const startingTitles = ["Coordinates", "GENCODE 50 basic", "Human cCREs"];
const dnase = "Aggregate DNase, all ENCODE biosamples";
const signals = [
  dnase,
  "Aggregate ATAC, all ENCODE biosamples",
  "Aggregate H3K4me3, all ENCODE biosamples",
  "Aggregate H3K27ac, all ENCODE biosamples",
  "Aggregate CTCF, all ENCODE biosamples",
];

const savedTitles = () => server.stored.get(id)!.snapshot.tracks.map((track) => track.base.title);
const labeled = (label: string) => document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (element) => element.textContent === text,
  );

async function click(element: Element | null | undefined) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}

async function openTracksPanel() {
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(savedTitles()).toEqual(startingTitles));
  await click(document.querySelector('nav[aria-label="Workspace"] button[aria-label="Tracks"]'));
}

async function expand(group: string) {
  const header = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[aria-expanded="false"]')].find(
      (element) => element.textContent?.startsWith(group),
    );
    expect(found).toBeDefined();
    return found;
  });
  await click(header);
  // A Library collection's tracks load when it is first opened.
  await vi.waitFor(() => expect(labeled(`Loading ${group}`)).toBeNull());
}

async function search(text: string) {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Search tracks"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

it("adds Library tracks to the open session from the Tracks panel, skipping files it shows", async () => {
  await openTracksPanel();

  // The starter tracks show the same files as these Library tracks.
  await expand("Gene annotations");
  expect(labeled("GENCODE 50 basic is loaded")).not.toBeNull();
  expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull();
  await expand("cCREs");
  expect(labeled("Human cCREs, all ENCODE biosamples is loaded")).not.toBeNull();

  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));
  expect(labeled(`${dnase} is loaded`)).not.toBeNull();

  // The whole collection adds the rest; the session keeps its one copy of DNase.
  await click(labeled("Add Aggregate signals to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));
  expect(document.body.textContent).toContain("Added 4 tracks. 1 was already loaded.");
});

it("searches and adds Library collections that have not been opened", async () => {
  await openTracksPanel();

  // Adding a whole collection loads its tracks first.
  await click(labeled("Add Aggregate signals to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));

  // A search looks through Library collections nobody opened yet.
  await search("comprehensive");
  await vi.waitFor(() =>
    expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull(),
  );
  expect(document.body.textContent).not.toContain("Aggregate signals");
});

it("saves copies of the session's file tracks to the default collection", async () => {
  await openTracksPanel();

  await click(button("Save session tracks"));
  // The ruler has no file to save.
  expect(labeled("Coordinates")).toBeNull();
  await click(button("Save 2 tracks"));

  await vi.waitFor(() => expect(server.collections).toHaveLength(1));
  expect(server.collections[0]).toMatchObject({
    name: "Default collection",
    tracks: [
      {
        entry: { type: "gene", base: { title: "GENCODE 50 basic" } },
        origin: "gencode-genes::gencode-50-basic",
      },
      {
        entry: { type: "ccre-bigbed", base: { title: "Human cCREs" } },
        origin: "ccres::registry",
      },
    ],
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Default collection2 tracks"));
  expect(document.body.textContent).toContain("Added 2 tracks to Default collection");

  // The panel's messages share the page's one notice, so an add replaces the save's Undo offer
  // instead of stacking over it.
  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(document.body.textContent).toContain(`Added ${dnase}.`));
  await vi.waitFor(() =>
    expect(document.body.textContent).not.toContain("Added 2 tracks to Default collection"),
  );
});
