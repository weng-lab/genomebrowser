// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { expandTrackGridGroup, route, stubLayout, WorkspaceApp } from "./workspaceApp";
import CollectionsPath from "../app/(workspace)/collections/[[...path]]/page";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import type { Collection } from "../features/collections/schema";
import type { SessionSnapshot } from "../features/sessions/snapshot";
import { snapshot } from "../features/sessions/storeSnapshot";
import { enter, field, press } from "./domInput";
import { installSessionServer, type SessionServer } from "./sessionServer";

// The workspace, the open session, its autosave, and the Collections page are real. Next routing,
// Clerk, and `fetch` are replaced; see workspaceApp.tsx and sessionServer.ts.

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const defaults = () => snapshot(createStores("hg38")!);
const startingTitles = ["Coordinates", "GENCODE 50 basic", "Human cCREs"];
const gencode50 = "GENCODE 50 basic";
const gencode40 = "GENCODE 40 comprehensive";

const text = () => document.body.textContent ?? "";
const heading = () => document.querySelector("h1")?.textContent;
const savedTitles = (id: string) =>
  server.stored.get(id)!.snapshot.tracks.map((track) => track.base.title);

async function click(element: Element | null | undefined) {
  expect(element).toBeTruthy();
  await act(async () => (element as HTMLElement).click());
}

const buttonWithText = (label: string, within = "") =>
  [...document.querySelectorAll<HTMLButtonElement>(`${within} button`)].find(
    (button) => button.textContent === label,
  );
const noticeButton = (label: string) => buttonWithText(label, ".MuiSnackbar-root");
const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === label,
  );

function row(title: string) {
  const found = [...document.querySelectorAll<HTMLElement>('[role="row"]')].find(
    (each) =>
      each.textContent.includes(title) ||
      each.querySelector(`[aria-label="Actions for track ${title}"]`),
  );
  if (!found) throw new Error(`No row shows ${title}`);
  return found;
}
/** The In session column's toggle for a track: it removes the track when the session has it. */
const toggle = (title: string) =>
  row(title).querySelector<HTMLButtonElement>(
    `button[aria-label="Remove ${title} from the session"], button[aria-label="Add ${title} to the session"]`,
  );
const inSession = (title: string) =>
  toggle(title)?.getAttribute("aria-label") === `Remove ${title} from the session`;
/** The In session column's button for a track the session shows another version of. */
const versionMark = (title: string) =>
  row(title).querySelector<HTMLButtonElement>(
    `button[aria-label^="The session shows"][aria-label*="${title}"]`,
  );
/** Chooses an item of the menu that a track's other version in the session opens. */
async function chooseVersion(title: string, item: string) {
  await click(versionMark(title));
  await click(menuItem(item));
}
const checkbox = (title: string) => row(title).querySelector<HTMLInputElement>("input")!;
const headers = () =>
  [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')]
    .map((header) => header.textContent.trim())
    .filter(Boolean);
/** The selection bar's buttons for the session, by their labels. */
const barButtons = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Selection"] button')]
    .map((button) => button.textContent)
    .filter((label) => /session|switch/.test(label));
const barButton = (start: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Selection"] button')].find(
    (button) => button.textContent.startsWith(start),
  );
/** The selection bar's first button, which adds the selected tracks to the session. */
const addButton = () =>
  [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Selection"] button')][0];
const dialogButton = (label: string) => buttonWithText(label, '[role="dialog"]');

/** The Collections page with no session open. */
async function visitCollections() {
  route.reset("/collections");
  await act(async () => root!.render(<WorkspaceApp />));
}

/** The Collections page, reached from the browser with `session` saved and open. */
async function visitWithSession(session: SessionSnapshot) {
  const id = server.add("Session", session);
  route.reset(`/browser/${id}`);
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(heading()).toBe("Session"));
  await click(document.querySelector(`nav a[aria-label="Collections"]`));
  expect(route.pathname()).toBe("/collections");
  return id;
}

/** The tree item whose label starts with `name`, once the tree shows it. */
const treeItem = (name: string) =>
  vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((each) =>
      each.querySelector(".MuiTreeItem-label")?.textContent.startsWith(name),
    );
    expect(found).toBeDefined();
    return found!;
  });

/**
 * Opens a Library collection on the Collections page, from its group, which starts closed, and
 * waits for its tracks.
 */
async function openLibraryCollection(group: string, name: string, firstTrack: string) {
  // The group's arrow opens it in the tree without showing its own page, which lists every one
  // of its collections.
  await click((await treeItem(group)).querySelector(".MuiTreeItem-iconContainer"));
  await click((await treeItem(name)).querySelector(".MuiTreeItem-content"));
  if (name === "GENCODE") {
    await expandTrackGridGroup("v50");
    await expandTrackGridGroup("v40");
  }
  await vi.waitFor(() => expect(() => row(firstTrack)).not.toThrow());
}

it("names what it shows in the URL, moving a Library collection to its group's path", async () => {
  // The route sends a path under another group, as after a regrouping, to the collection's own.
  route.reset("/collections/library/encode/mohd-rna");
  await CollectionsPath({ params: Promise.resolve({ path: ["library", "encode", "mohd-rna"] }) });
  await vi.waitFor(() => expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna"));
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD RNA"));

  // A group's arrow opens it without leaving the collection.
  const gencode = await treeItem("Gene Annotations");
  await click(gencode.querySelector(".MuiTreeItem-iconContainer"));
  expect(gencode.getAttribute("aria-expanded")).toBe("true");
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna");

  const header = (name: string) =>
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        'nav[aria-label="Tracks and collections"] button',
      ),
    ].find((button) => button.textContent === name);
  await click(header("Library"));
  expect(route.pathname()).toBe("/collections/library");
  await click((await treeItem("SCREEN")).querySelector(".MuiTreeItem-content"));
  expect(route.pathname()).toBe("/collections/library/screen");
  await click(header("My collections"));
  expect(route.pathname()).toBe("/collections");
});

it("lists the built-in collections after the user's own, and offers no way to rename or delete them", async () => {
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Zebrafish",
      builtIn: null,
      tracks: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  await visitCollections();
  await treeItem("Default tracks");
  const names = ["Zebrafish", "My custom tracks", "Default tracks"];
  const inTree = [...document.querySelectorAll('[role="treeitem"] .MuiTreeItem-label')]
    .map((label) => names.find((name) => label.textContent.startsWith(name)))
    .filter(Boolean);
  expect(inTree).toEqual(names);
  const menus = () =>
    [...document.querySelectorAll('button[aria-label^="Actions for collection"]')].map((button) =>
      button.getAttribute("aria-label"),
    );
  await vi.waitFor(() => expect(menus()).toEqual(["Actions for collection Zebrafish"]));

  const line = "New sessions start with the coordinates ruler and these tracks.";
  await click((await treeItem("My custom tracks")).querySelector(".MuiTreeItem-content"));
  expect(document.querySelector("main h2")?.textContent).toBe("My custom tracks");
  expect(menus()).toEqual([]);
  expect(text()).not.toContain(line);
  await click((await treeItem("Default tracks")).querySelector(".MuiTreeItem-content"));
  expect(document.querySelector("main h2")?.textContent).toBe("Default tracks");
  expect(menus()).toEqual([]);
  expect(text()).toContain(line);
  await vi.waitFor(() => expect(() => row(gencode50)).not.toThrow());
});

it("adds and removes tracks from the In session column, with Undo and Open", async () => {
  const id = await visitWithSession(defaults());
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode50);

  // The column sits at the right, apart from the checkboxes. The starter GENCODE track is another
  // version of the Library's.
  expect(headers().at(-1)).toBe("In session");
  expect(versionMark(gencode50)?.getAttribute("aria-label")).toBe(
    `The session shows another version of ${gencode50}: different color and metadata`,
  );
  expect(inSession(gencode40)).toBe(false);

  await click(toggle(gencode40));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([...startingTitles, gencode40]));
  expect(inSession(gencode40)).toBe(true);
  expect(text()).toContain(`Added ${gencode40}.`);

  // Undo takes the added track back out, and only it.
  await click(noticeButton("Undo"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(startingTitles));
  expect(inSession(gencode40)).toBe(false);
  expect(text()).toContain(`Removed ${gencode40} from the session.`);

  // The check removes a track; Undo puts it back in its place.
  await chooseVersion(gencode50, "Switch to this version");
  await vi.waitFor(() => expect(inSession(gencode50)).toBe(true));
  await click(toggle(gencode50));
  await vi.waitFor(() =>
    expect(savedTitles(id)).toEqual(startingTitles.filter((title) => title !== gencode50)),
  );
  expect(inSession(gencode50)).toBe(false);
  await click(noticeButton("Undo"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(startingTitles));
  expect(text()).toContain(`Put ${gencode50} back in the session.`);

  // A row's menu adds it too; Open goes to the browser.
  await click(row(gencode40).querySelector(`[aria-label="Actions for track ${gencode40}"]`));
  await click(menuItem("Add to session"));
  await vi.waitFor(() => expect(savedTitles(id)).toContain(gencode40));
  await click(noticeButton("Open"));
  await vi.waitFor(() => expect(route.pathname()).toBe(`/browser/${id}`));
});

it("adds, switches, and removes the selected tracks, clearing the selection", async () => {
  const id = await visitWithSession(defaults());
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode50);

  await click(checkbox(gencode50));
  await click(checkbox(gencode40));
  expect(barButtons()).toEqual([
    "Add 1 to session",
    "Switch 1 in session",
    "Remove 1 from session",
  ]);
  await click(barButton("Add 1 to session"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([...startingTitles, gencode40]));
  // The selection clears, so no rows stay selected unseen.
  expect(document.querySelector('[aria-label="Selection"]')).toBeNull();
  expect(text()).toContain(`Added ${gencode40}. 1 was already in session.`);

  // With every file in the session, Add is left out, and Switch once each is this version.
  await click(checkbox(gencode50));
  await click(checkbox(gencode40));
  expect(barButtons()).toEqual(["Switch 1 in session", "Remove 2 from session"]);
  await click(barButton("Switch 1 in session"));
  expect(document.querySelector('[aria-label="Selection"]')).toBeNull();
  expect(text()).toContain(`Switched ${gencode50} to this collection’s version.`);
  await click(checkbox(gencode50));
  await click(checkbox(gencode40));
  expect(barButtons()).toEqual(["Remove 2 from session"]);
  await click(barButton("Remove 2 from session"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(["Coordinates", "Human cCREs"]));
  expect(document.querySelector('[aria-label="Selection"]')).toBeNull();
  expect(text()).toContain("Removed 2 tracks from the session.");
});

/** Versions of one signal, which show the same file with their own names and colors. */
const liver = {
  red: { title: "Red liver", color: "#ff0000" },
  blue: { title: "Blue liver", color: "#0000ff" },
  green: { title: "Green liver", color: "#00aa00" },
};
const liverEntry = (base: { title: string; color: string }) => ({
  type: "bigwig",
  base: { ...base, display: "full", height: 50 },
  config: { url: "https://example.org/liver.bw" },
});

/** The starting session with a track of each of `versions` below its own. */
const sessionWith = (...versions: { title: string; color: string }[]) => {
  const session = defaults();
  const added = versions.map((version) => {
    const { base, ...entry } = liverEntry(version);
    return { ...entry, base: { ...base, id: version.title }, source: "user" as const };
  });
  return { ...session, tracks: [...session.tracks, ...added] };
};

/** The user's Liver study, holding `versions`, with `session` open. */
async function visitLiverStudy(
  versions: { title: string; color: string }[],
  session: SessionSnapshot,
) {
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Liver study",
      builtIn: null,
      tracks: versions.map((version) => ({
        id: crypto.randomUUID(),
        entry: liverEntry(version),
      })),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const id = await visitWithSession(session);
  await click((await treeItem("Liver study")).querySelector(".MuiTreeItem-content"));
  await vi.waitFor(() => expect(() => row(versions[0].title)).not.toThrow());
  return id;
}

it("adds every version selected of one file, each once, until the session shows that file", async () => {
  const { red, blue } = liver;
  // The second Red liver is the same version as the first.
  const id = await visitLiverStudy([red, blue, red], defaults());
  const selectBoth = async () => {
    await click(checkbox("Red liver"));
    await click(checkbox("Blue liver"));
  };

  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  expect(barButtons()).toEqual(["Add 2 to session"]);
  await click(barButton("Add 2 to session"));
  await vi.waitFor(() =>
    expect(savedTitles(id)).toEqual([...startingTitles, "Red liver", "Blue liver"]),
  );
  expect(text()).toContain("Added 2 tracks.");
  expect(text()).not.toContain("already in session");

  // Each row has its own track in the session, so removing both takes no more than was chosen.
  await selectBoth();
  expect(barButtons()).toEqual(["Remove 2 from session"]);
  await click(barButton("Remove 2 from session"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(startingTitles));

  // Once the session shows one version, the other isn't added with it. Either could take its
  // place, so the bar can't switch it to both.
  await click(toggle("Red liver"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([...startingTitles, "Red liver"]));
  expect(versionMark("Blue liver")).toBeTruthy();
  await selectBoth();
  expect(barButtons()).toEqual([
    "Can’t switch: several versions of one track",
    "Remove 1 from session",
  ]);
  expect(barButton("Can’t switch")?.disabled).toBe(true);
});

it("switches a session track to a collection's version in its place, or shows both", async () => {
  const { red, blue } = liver;
  // Red liver sits above a track of another file, in the middle of the session.
  const session = sessionWith(red);
  const [ruler, ...others] = session.tracks;
  const id = await visitLiverStudy([red, blue], {
    ...session,
    tracks: [ruler, others.at(-1)!, ...others.slice(0, -1)],
  });
  const shown = () => server.stored.get(id)!.snapshot.tracks.map(({ base }) => base);
  expect(inSession("Red liver")).toBe(true);

  await act(async () => versionMark("Blue liver")!.focus());
  await chooseVersion("Blue liver", "Switch to this version");
  await vi.waitFor(() =>
    expect(shown()[1]).toMatchObject({ id: "Red liver", title: "Blue liver", color: "#0000ff" }),
  );
  // The arrows became a check, which has the keyboard's focus, so Tab goes on from the row.
  expect(document.activeElement).toBe(toggle("Blue liver"));
  expect(shown()).toHaveLength(4);
  expect(inSession("Blue liver")).toBe(true);
  expect(versionMark("Red liver")).toBeTruthy();
  expect(text()).toContain("Switched Red liver to Blue liver.");
  await click(noticeButton("Undo"));
  await vi.waitFor(() =>
    expect(shown()[1]).toMatchObject({ id: "Red liver", title: "Red liver", color: "#ff0000" }),
  );

  // Both can show at once. Then each check removes only its own version, whose Undo brings it
  // back though the session shows the other.
  await chooseVersion("Blue liver", "Add as another track");
  const both = ["Coordinates", "Red liver", ...startingTitles.slice(1), "Blue liver"];
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(both));
  await click(toggle("Red liver"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([...startingTitles, "Blue liver"]));
  await click(noticeButton("Undo"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(both));
});

it("keeps what was edited since a switch when it's undone", async () => {
  // Versions of both starter file tracks under other names, which one switch puts in the session.
  const starters = defaults().tracks.filter(({ type }) => type !== "ruler");
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "My versions",
      builtIn: null,
      tracks: starters.map(({ type, base: { id: _id, ...base }, config }) => ({
        id: crypto.randomUUID(),
        entry: { type, base: { ...base, title: `My ${base.title}` }, config },
      })),
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const id = await visitWithSession(defaults());
  await click((await treeItem("My versions")).querySelector(".MuiTreeItem-content"));
  await vi.waitFor(() => expect(() => row("My Human cCREs")).not.toThrow());
  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  await click(barButton("Switch 2 in session"));
  const switched = ["Coordinates", "My GENCODE 50 basic", "My Human cCREs"];
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(switched));

  // Rename one in the browser, then undo the switch from its notice, which is still open.
  await click(document.querySelector('nav a[aria-label="Browser"]'));
  const control = (label: string) =>
    vi.waitFor(() => {
      const found = document.querySelector(`button[aria-label="${label}"]`);
      expect(found).toBeTruthy();
      return found!;
    });
  await click(await control("Actions for track My Human cCREs"));
  await click(await control("Settings for My Human cCREs"));
  const title = field(document.querySelector("#right-panel")!, "Title");
  await enter(title, "Renamed cCREs");
  await press(title, "Enter");
  await vi.waitFor(() => expect(savedTitles(id)).toContain("Renamed cCREs"));
  await click(noticeButton("Undo"));
  await vi.waitFor(() =>
    expect(savedTitles(id)).toEqual(["Coordinates", gencode50, "Renamed cCREs"]),
  );
  expect(text()).toContain(
    `Switched ${gencode50} back. Renamed cCREs has changed since, so it stays as it is.`,
  );
});

it("saves the session's version of a track over the collection's", async () => {
  const { red, blue } = liver;
  await visitLiverStudy([blue], sessionWith(red));
  const saved = () => server.ownCollections()[0].tracks.map(({ entry }) => entry.base);

  await chooseVersion("Blue liver", "Save the session’s version here");
  await vi.waitFor(() => expect(saved()).toMatchObject([red]), { timeout: 5_000 });
  expect(inSession("Red liver")).toBe(true);
  await vi.waitFor(() => expect(noticeButton("Undo")).toBeTruthy());
  await click(noticeButton("Undo"));
  await vi.waitFor(() => expect(saved()).toMatchObject([blue]));
  expect(versionMark("Blue liver")).toBeTruthy();
});

it("lists the session's versions to choose from when it shows several", async () => {
  const { red, blue, green } = liver;
  const id = await visitLiverStudy([green], sessionWith(red, blue));
  await click(checkbox("Green liver"));
  expect(barButtons()).toEqual(["Can’t switch: shown in several tracks", "Remove 2 from session"]);
  await click(checkbox("Green liver"));

  await click(versionMark("Green liver"));
  const items = [...document.querySelectorAll('[role="menu"] li')].map((item) => item.textContent);
  expect(items.filter(Boolean)).toEqual([
    "Switch a session track to this version",
    "Red liverDifferent name and color",
    "Blue liverDifferent name and color",
    "Save a session track’s version here",
    "Red liverDifferent name and color",
    "Blue liverDifferent name and color",
    "Add as another track",
    "Remove 2 from session",
  ]);
  // Screen readers get what the dots and headings show, as versions often share a name.
  const spoken = [...document.querySelectorAll('[role="menuitem"][aria-label]')];
  expect(spoken.map((item) => item.getAttribute("aria-label"))).toEqual([
    "Red liver, #FF0000, Different name and color: Switch a session track to this version",
    "Blue liver, #0000FF, Different name and color: Switch a session track to this version",
    "Red liver, #FF0000, Different name and color: Save a session track’s version here",
    "Blue liver, #0000FF, Different name and color: Save a session track’s version here",
  ]);
  await click(menuItem("Blue liverDifferent name and color"));
  await vi.waitFor(() =>
    expect(savedTitles(id)).toEqual([...startingTitles, "Red liver", "Green liver"]),
  );
});

it("says which track is which when the session's versions look the same", async () => {
  const { red, green } = liver;
  const session = sessionWith(red, red, red);
  // Below the starting three. The last two are both taller than the row, by different amounts.
  const tracks = session.tracks.map((track, index) => ({
    ...track,
    base: { ...track.base, id: `${index}`, height: [0, 0, 0, 50, 80, 120][index] || 50 },
  }));
  const id = await visitLiverStudy([green], { ...session, tracks });
  await click(versionMark("Green liver"));
  const choices = [
    "Red liverDifferent name and color",
    "Red liverDifferent name, color, and height · Track 5 of 6",
    "Red liverDifferent name, color, and height · Track 6 of 6",
  ];
  const items = [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent);
  expect(items.slice(0, 6)).toEqual([...choices, ...choices]);
  await click(menuItem(choices[2]));
  await vi.waitFor(() =>
    expect(savedTitles(id)).toEqual([...startingTitles, "Red liver", "Red liver", "Green liver"]),
  );
});

it("asks before removing rows when one takes a version nobody chose", async () => {
  const { red, blue, green } = liver;
  // Green isn't in the session, so its row takes both that are, which is as many as were chosen.
  const id = await visitLiverStudy([red, green], sessionWith(red, blue));
  await click(checkbox("Red liver"));
  await click(checkbox("Green liver"));
  await click(barButton("Remove 2 from session"));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "In all, 2 tracks are removed.",
  );
  expect(savedTitles(id)).toEqual([...startingTitles, "Red liver", "Blue liver"]);
  await click(dialogButton("Remove 2 tracks"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(startingTitles));
});

it("asks before removing every version the session shows of a file", async () => {
  // The starter GENCODE track, and a copy of it in another color.
  const session = defaults();
  const gencode = session.tracks.find(({ base }) => base.title === gencode50)!;
  const copy = {
    ...gencode,
    base: { ...gencode.base, id: "gencode-red", title: "Red GENCODE", color: "#ff0000" },
  };
  const id = await visitWithSession({ ...session, tracks: [...session.tracks, copy] });
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode50);

  await click(versionMark(gencode50));
  // The Library's tracks can't change, so nothing saves over them.
  expect(document.querySelector('[role="menu"]')?.textContent).not.toContain("Save");
  await click(menuItem("Remove 2 from session"));
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "The session shows this file in 2 tracks",
  );
  await click(dialogButton("Cancel"));
  expect(savedTitles(id)).toContain("Red GENCODE");

  await chooseVersion(gencode50, "Remove 2 from session");
  await click(dialogButton("Remove 2 tracks"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual(["Coordinates", "Human cCREs"]));
  await click(noticeButton("Undo"));
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([...startingTitles, "Red GENCODE"]));
});

it("ends a question about removing when another session opens, removing nothing", async () => {
  // Both sessions show the GENCODE file in two tracks.
  const session = defaults();
  const gencode = session.tracks.find(({ base }) => base.title === gencode50)!;
  const copy = {
    ...gencode,
    base: { ...gencode.base, id: "gencode-red", title: "Red GENCODE", color: "#ff0000" },
  };
  const other = server.add("Other", { ...session, tracks: [...session.tracks, copy] });
  const id = await visitWithSession({ ...session, tracks: [...session.tracks, copy] });
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode50);
  await chooseVersion(gencode50, "Remove 2 from session");
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "The session shows this file in 2 tracks",
  );

  // The question was about the first session, so opening another ends it.
  await click(document.querySelector('button[aria-label="Session menu"]'));
  const otherLink = await vi.waitFor(() => {
    const found = [...document.querySelectorAll("a")].find(
      (a) => a.querySelector(".MuiListItemText-primary")?.textContent === "Other",
    );
    expect(found).toBeDefined();
    return found;
  });
  await click(otherLink);
  await vi.waitFor(() => expect(document.querySelector("h1")?.textContent).toBe("Other"));
  await vi.waitFor(() =>
    expect(document.querySelector('[role="dialog"]')?.textContent ?? "").not.toContain(
      "The session shows this file",
    ),
  );
  expect(savedTitles(other)).toContain("Red GENCODE");
  expect(savedTitles(id)).toContain("Red GENCODE");
});

it("says tracks can't be added without a session open", async () => {
  // Without a session there is no column, and nothing to add to.
  await visitCollections();
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode50);
  expect(headers()).not.toContain("In session");
  await click(checkbox(gencode40));
  expect(addButton()?.textContent).toBe("Add to session");
  expect(addButton()?.disabled).toBe(true);
});

it("says when the session has no room for the tracks", async () => {
  // A session two tracks from its limit of 50.
  const filler = Array.from({ length: 45 }, (_, index) => ({
    type: "bigwig",
    base: {
      id: `filler-${index}`,
      title: `Filler ${index}`,
      display: "full",
      height: 30,
      color: "#000000",
    },
    config: { url: `https://example.org/filler-${index}.bigWig` },
    source: "user" as const,
  }));
  const nearlyFull = defaults();
  await visitWithSession({ ...nearlyFull, tracks: [...nearlyFull.tracks, ...filler] });
  await openLibraryCollection(
    "SCREEN",
    "Aggregate signals",
    "Aggregate DNase, all ENCODE biosamples",
  );
  await click(document.querySelector('[role="columnheader"] input[type="checkbox"]'));
  expect(addButton()?.textContent).toBe("Session has room for 2");
  expect(addButton()?.disabled).toBe(true);
  await click(checkbox("Aggregate DNase, all ENCODE biosamples"));
  await click(checkbox("Aggregate ATAC, all ENCODE biosamples"));
  await click(checkbox("Aggregate H3K4me3, all ENCODE biosamples"));
  expect(addButton()?.textContent).toBe("Add 2 to session");
  expect(addButton()?.disabled).toBe(false);
});

it("deletes a collection to Recently deleted, where it can be restored or deleted forever", async () => {
  const made = (name: string): Collection => ({
    id: crypto.randomUUID(),
    assembly: "hg38",
    name,
    builtIn: null,
    tracks: [
      {
        id: crypto.randomUUID(),
        entry: {
          type: "bigwig",
          base: { title: `${name} signal`, display: "full", height: 50, color: "#2266aa" },
          config: { url: `https://data.example.test/${encodeURIComponent(name)}.bigWig` },
        },
      },
    ],
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  server.collections = [made("Liver study"), made("Kidney study")];
  await visitCollections();
  const deleteFromItsPage = async (name: string) => {
    await click((await treeItem(name)).querySelector(".MuiTreeItem-content"));
    await click(document.querySelector(`button[aria-label="Actions for collection ${name}"]`));
    await click(menuItem("Delete collection"));
    expect(text()).toContain("go to Recently deleted, where you can restore them for 30 days");
    await click(dialogButton("Delete collection"));
    await vi.waitFor(() => expect(text()).toContain(`Deleted ${name}`));
  };

  await deleteFromItsPage("Liver study");
  expect(server.deletedCollections.map(({ name }) => name)).toEqual(["Liver study"]);
  await click((await treeItem("Recently deleted")).querySelector(".MuiTreeItem-content"));
  expect(route.pathname()).toBe("/collections/trash");
  await vi.waitFor(() => expect(text()).toContain("Collection · 1 track"));
  expect(text()).toContain("30 days left");

  // Restore puts it back in the tree.
  await click(document.querySelector('button[aria-label="Restore Liver study"]'));
  await vi.waitFor(() => expect(text()).toContain("Nothing deleted"));
  expect(text()).toContain("Restored Liver study");
  await treeItem("Liver study");

  // Delete forever asks first, then leaves nothing to restore.
  await deleteFromItsPage("Kidney study");
  await click((await treeItem("Recently deleted")).querySelector(".MuiTreeItem-content"));
  await vi.waitFor(() =>
    expect(document.querySelector('button[aria-label="Delete Kidney study forever"]')).toBeTruthy(),
  );
  await click(document.querySelector('button[aria-label="Delete Kidney study forever"]'));
  expect(text()).toContain("This can’t be undone.");
  await click(dialogButton("Delete forever"));
  await vi.waitFor(() => expect(text()).toContain("Deleted Kidney study forever"));
  expect(text()).toContain("Nothing deleted");
  expect(server.deletedCollections).toEqual([]);
  expect(server.ownCollections().map(({ name }) => name)).toEqual(["Liver study"]);
});

it("adds selected tracks in the order the table shows, sorted, though the Library's order differs", async () => {
  const id = await visitWithSession({ ...defaults(), tracks: [], pinnedTrackIds: [] });
  const dnase = "Aggregate DNase, all ENCODE biosamples";
  const atac = "Aggregate ATAC, all ENCODE biosamples";
  await openLibraryCollection("SCREEN", "Aggregate signals", dnase);
  await click(checkbox(dnase));
  await click(checkbox(atac));
  const header = [...document.querySelectorAll<HTMLElement>('[role="columnheader"]')].find((each) =>
    each.textContent.startsWith("Name"),
  );
  await click(header);
  await vi.waitFor(() => expect(header!.getAttribute("aria-sort")).toBe("ascending"));
  await click(addButton());
  await vi.waitFor(() => expect(savedTitles(id)).toEqual([atac, dnase]));
});
