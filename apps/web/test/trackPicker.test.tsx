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
// A list row's button is not a <button>, so its role names it.
const button = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('button, [role="button"]')].find(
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

/** Open the row named `name`: a Library group, or a collection, whose tracks load when opened. */
async function expand(name: string) {
  const header = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[aria-expanded="false"]')].find(
      (element) => element.textContent?.startsWith(name),
    );
    expect(found).toBeDefined();
    return found;
  });
  await click(header);
  // A Library collection's tracks load when it is first opened.
  await vi.waitFor(() => expect(labeled(`Loading ${name}`)).toBeNull());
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

  // Library groups start closed, and list their collections once opened.
  expect(labeled("Open GENCODE in Collections")).toBeNull();
  // The starter tracks show the same files as these Library tracks.
  await expand("Gene Annotations");
  await expand("GENCODE");
  expect(labeled("Remove GENCODE 50 basic from the session")).not.toBeNull();
  expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull();
  await expand("SCREEN");
  await expand("cCREs");
  expect(labeled("Remove Human cCREs, all ENCODE biosamples from the session")).not.toBeNull();

  await expand("ENCODE");
  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));
  expect(labeled(`Remove ${dnase} from the session`)).not.toBeNull();
  // An add offers Undo, as on the Collections page, but not Open: the browser is beside it.
  expect(button("Undo")).toBeDefined();
  expect(button("Open")).toBeUndefined();

  // The whole collection adds the rest; the session keeps its one copy of DNase.
  await click(button("Add all 5 tracks"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));
  expect(document.body.textContent).toContain("Added 4 tracks. 1 was already in session.");
  // With every file in the session, the row says so rather than offer an add that fails.
  await vi.waitFor(() =>
    expect(button("Already in session")?.getAttribute("aria-disabled")).toBe("true"),
  );
});

it("adds every track of NCBI RefSeq as one track set, joining a member the session shows", async () => {
  const savedSets = () => server.stored.get(id)!.snapshot.trackSets ?? [];
  const savedIds = (titles: string[]) =>
    server.stored
      .get(id)!
      .snapshot.tracks.filter(({ base }) => titles.includes(base.title))
      .map(({ base }) => base.id);
  await openTracksPanel();
  await expand("Gene Annotations");
  await expand("NCBI RefSeq");

  // One track goes in on its own.
  await click(labeled("Add RefSeq Curated to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "RefSeq Curated"]));
  expect(savedSets()).toEqual([]);

  // Adding the whole collection groups the new track with the one the session shows.
  await click(button("Add all 2 tracks"));
  const refSeq = ["RefSeq Curated", "RefSeq All"];
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...refSeq]));
  await vi.waitFor(() =>
    expect(savedSets()).toEqual([
      expect.objectContaining({ title: "NCBI RefSeq", trackIds: savedIds(refSeq) }),
    ]),
  );

  // Undo takes back the track it added, which leaves too few for a set.
  await click(button("Undo"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "RefSeq Curated"]));
  expect(savedSets()).toEqual([]);
});

it("removes a track from the session with its check, as the Collections page does", async () => {
  // The starter GENCODE track, and a copy of it in another color.
  const session = snapshot(createStores("hg38")!);
  const gencode = session.tracks.find(({ base }) => base.title === "GENCODE 50 basic")!;
  const copy = {
    ...gencode,
    base: { ...gencode.base, id: "gencode-red", title: "Red GENCODE", color: "#ff0000" },
  };
  id = server.add("Session", { ...session, tracks: [...session.tracks, copy] });
  route.reset(`/browser/${id}`);
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "Red GENCODE"]));
  await click(document.querySelector('nav[aria-label="Workspace"] button[aria-label="Tracks"]'));

  // One session track shows the cCREs file, so the check removes it at once; Undo puts it back.
  const ccres = "Human cCREs, all ENCODE biosamples";
  await expand("SCREEN");
  await expand("cCREs");
  await click(labeled(`Remove ${ccres} from the session`));
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual(["Coordinates", "GENCODE 50 basic", "Red GENCODE"]),
  );
  expect(labeled(`Add ${ccres} to the session`)).not.toBeNull();
  expect(document.body.textContent).toContain("Removed Human cCREs from the session.");
  await click(button("Undo"));
  // Back at the bottom.
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual([
      "Coordinates",
      "GENCODE 50 basic",
      "Red GENCODE",
      "Human cCREs",
    ]),
  );

  // Two show the GENCODE 50 file, so it asks first.
  await expand("Gene Annotations");
  await expand("GENCODE");
  const question = () => document.querySelector('[role="dialog"]');
  await click(labeled("Remove GENCODE 50 basic from the session"));
  expect(question()?.textContent).toContain("The session shows this file in 2 tracks");

  // The question is about that session: opening another ends it, removing nothing from either.
  const other = server.add("Other", { ...session, tracks: [...session.tracks, copy] });
  await act(async () => route.push(`/browser/${other}`));
  await vi.waitFor(() => expect(question()).toBeNull());
  expect(server.stored.get(other)!.snapshot.tracks).toHaveLength(session.tracks.length + 1);
  await act(async () => route.back());
  await vi.waitFor(() =>
    expect(labeled("Remove GENCODE 50 basic from the session")).not.toBeNull(),
  );
  expect(savedTitles()).toContain("Red GENCODE");

  await click(labeled("Remove GENCODE 50 basic from the session"));
  await click(button("Remove 2 tracks"));
  await vi.waitFor(() => expect(savedTitles()).toEqual(["Coordinates", "Human cCREs"]));
});

it("links every collection and Library group to the Collections page", async () => {
  await openTracksPanel();
  const opener = (name: string) => labeled(`Open ${name} in Collections`);

  expect(opener("Gene Annotations")?.getAttribute("href")).toBe(
    "/collections/library/gene-annotations",
  );
  expect(opener("Variants and Associations")?.getAttribute("href")).toBe(
    "/collections/library/variants-and-associations",
  );
  expect(opener("Repeat annotations")?.getAttribute("href")).toBe(
    "/collections/library/ucsc-assembly-repeats",
  );
  expect(opener("MOHD")?.getAttribute("href")).toBe("/collections/library/mohd");
  await expand("ENCODE");
  expect(opener("Aggregate signals")?.getAttribute("href")).toBe(
    "/collections/library/encode/encode-aggregate-signals",
  );
  await expand("MOHD");
  expect(opener("MOHD RNA")?.getAttribute("href")).toBe("/collections/library/mohd/mohd-rna");

  // MOHD RNA holds more tracks than a session, so it says what it holds instead of listing them.
  await expand("MOHD RNA");
  expect(document.body.textContent).toContain("Stranded RNA-seq signal");
  expect(document.body.textContent).toContain("Too many tracks to list here.");
  expect(button("Add all 3688 tracks")).toBeUndefined();
  expect(document.querySelector('[aria-label^="Add MOHD_"]')).toBeNull();

  // A search finds it by name, but doesn't look through its tracks.
  await search("MOHD R");
  await vi.waitFor(() => expect(opener("MOHD RNA")).not.toBeNull());
  expect(document.body.textContent).not.toContain("Aggregate signals");
  await search("MOHD_ER100001");
  await vi.waitFor(() => expect(document.body.textContent).toContain("Nothing matches."));
  expect(opener("MOHD RNA")).toBeNull();

  await search("MOHD R");
  const link = () =>
    [...document.querySelectorAll("a")].find(
      (element) => element.textContent === "Open in Collections",
    );
  await vi.waitFor(() => expect(link()).toBeDefined());
  await click(link());
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna");
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD RNA"));
  // The tree's groups start closed, but the one holding the collection opens to show it.
  const group = (name: string) =>
    [...document.querySelectorAll('[role="treeitem"][aria-expanded]')].find(
      (item) => item.querySelector(".MuiTreeItem-label")?.textContent === name,
    );
  expect(group("MOHD")?.getAttribute("aria-expanded")).toBe("true");
  expect(group("ENCODE")?.getAttribute("aria-expanded")).toBe("false");
  expect(document.querySelector('[role="treeitem"][aria-checked="true"]')?.textContent).toContain(
    "MOHD RNA",
  );

  // Each collection has its own URL, so another one replaces it, and Back returns.
  const item = [...document.querySelectorAll('[role="treeitem"]')].find((each) =>
    each.querySelector(".MuiTreeItem-label")?.textContent.startsWith("MOHD WGBS"),
  );
  await click(item?.querySelector(".MuiTreeItem-content"));
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-wgbs");
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD WGBS"));
  await act(async () => route.back());
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna");
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD RNA"));
});

it("searches Library collections that have not been opened, and adds what it finds", async () => {
  await openTracksPanel();

  // A search looks through Library collections nobody opened yet, in groups nobody opened.
  await search("comprehensive");
  await vi.waitFor(() =>
    expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull(),
  );
  expect(document.body.textContent).not.toContain("Aggregate signals");

  // Adding a collection the search found adds only its tracks that match.
  await search("Aggregate DNase");
  await vi.waitFor(() => expect(button("Add 1 matching track")).toBeDefined());
  await click(button("Add 1 matching track"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));

  await search("Segmental Duplications");
  await vi.waitFor(() =>
    expect(labeled("Add Segmental Duplications to the session")).not.toBeNull(),
  );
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
      { entry: { type: "gene", base: { title: "GENCODE 50 basic" } } },
      { entry: { type: "ccre-bigbed", base: { title: "Human cCREs" } } },
    ],
  });
  // Copies of Library tracks keep no link to the Library: tracks pair by file.
  for (const track of server.collections[0].tracks)
    expect(Object.keys(track).toSorted()).toEqual(["entry", "id"]);
  await vi.waitFor(() => expect(document.body.textContent).toContain("Default collection2 tracks"));
  expect(document.body.textContent).toContain("Added 2 tracks to Default collection");
  expect(labeled("Open Default collection in Collections")?.getAttribute("href")).toBe(
    `/collections/${server.collections[0].id}`,
  );

  // The panel's messages share the page's one notice, so an add replaces the save's Undo offer
  // instead of stacking over it.
  await expand("ENCODE");
  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(document.body.textContent).toContain(`Added ${dnase}.`));
  await vi.waitFor(() =>
    expect(document.body.textContent).not.toContain("Added 2 tracks to Default collection"),
  );
});

it("keeps the save dialog open until its save settles, since a sent save can't be called back", async () => {
  await openTracksPanel();
  // Hold the save: the session server holds only session requests.
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const serve = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    if (input === "/api/collections/default/tracks") await held;
    return serve(input, init);
  });
  const dialog = () => document.querySelector('[role="dialog"]');

  await click(button("Save session tracks"));
  await click(button("Save 2 tracks"));
  // Neither Cancel nor Escape closes it while the tracks are saving.
  expect(button("Cancel")).toHaveProperty("disabled", true);
  await act(async () => {
    dialog()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    // Longer than the dialog's fade-out, after which a closed dialog is gone.
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  });
  expect(dialog()).not.toBeNull();

  await act(async () => release());
  await vi.waitFor(() => expect(dialog()).toBeNull());
  expect(server.collections[0].tracks).toHaveLength(2);
});
