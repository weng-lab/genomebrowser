// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { libraryCollections, loadLibraryFile } from "../features/collections/library";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root | undefined;
let container: HTMLDivElement | undefined;
let server: SessionServer;
let id: string;

// The Library search reads every Library file, which a server keeps once read. Read them before
// the tests, as a running server has, so the first search answers as quickly as later ones.
beforeAll(async () => {
  await Promise.all(libraryCollections("hg38").map(({ id }) => loadLibraryFile(id)));
}, 30_000);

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
/** The button of a track the session shows another version of. */
const versionMark = (title: string) =>
  document.querySelector<HTMLElement>(
    `[aria-label^="The session shows"][aria-label*="of ${title}"]`,
  );
const menuItem = (label: string) =>
  [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === label);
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

const openPanel = () =>
  click(document.querySelector('nav[aria-label="Workspace"] button[aria-label="Add tracks"]'));

async function openTracksPanel() {
  await act(async () => root!.render(<WorkspaceApp />));
  await vi.waitFor(() => expect(savedTitles()).toEqual(startingTitles));
  await openPanel();
}

/** Show one of the panel's tabs: My collections or Library. */
async function showTab(name: string) {
  await click(
    [...document.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === name),
  );
}

/** Open a Library group, from the Library tab's list of groups. */
async function openGroup(name: string) {
  const back = [...document.querySelectorAll("nav[aria-label='Library path'] button")][0];
  if (back) await click(back);
  else await showTab("Library");
  const row = await vi.waitFor(() => {
    // A group's row is its name, then how many collections it holds.
    const found = [...document.querySelectorAll<HTMLElement>('[role="tabpanel"] button')].find(
      (element) => new RegExp(`^${name}\\d+ collections?$`).test(element.textContent ?? ""),
    );
    expect(found).toBeDefined();
    return found;
  });
  await click(row);
}

/** The link to a collection or Library group on the Collections page. */
const pageLink = (name: string) =>
  [...document.querySelectorAll("a")].find(
    (element) =>
      (element.getAttribute("aria-label") ?? element.textContent)
        ?.replace(/\s+/g, " ")
        .replace(/ →$/, "")
        .trim() === `Open ${name} in Tracks and collections`,
  );

/** Open the collection named `name`, whose tracks load when opened if it's the Library's. */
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
  return header;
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

  // The Library lists its groups, which open to their collections.
  await showTab("Library");
  expect(document.querySelector('[role="tabpanel"] [title="GENCODE"]')).toBeNull();
  // The starter tracks are other versions of these Library tracks.
  await openGroup("Gene Annotations");
  await expand("GENCODE");
  expect(labeled("Add GENCODE 40 comprehensive to the session")).toBeNull();
  await click(button("v50"));
  await click(button("v40"));
  expect(versionMark("GENCODE 50 basic")).not.toBeNull();
  expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull();
  await openGroup("SCREEN");
  await expand("cCREs");
  expect(versionMark("Human cCREs, all ENCODE biosamples")).not.toBeNull();

  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));
  expect(labeled(`Remove ${dnase} from the session`)).not.toBeNull();
  expect(document.body.textContent).toContain("5 tracks · 1 in session");
  // An add offers Undo, as on the Collections page, but not Open: the browser is beside it.
  expect(button("Undo")).toBeDefined();
  expect(button("Open")).toBeUndefined();

  // The card adds the rest; the session keeps its one copy of DNase.
  await click(labeled("Add all 5 tracks to the session (1 already in session)"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));
  expect(document.body.textContent).toContain("Added 4 tracks. 1 was already in session.");
  // With every file in the session, the card shows a check rather than offer an add that fails.
  await vi.waitFor(() =>
    expect(
      [...document.querySelectorAll('svg[role="img"] title')].map((title) => title.textContent),
    ).toContain("The session shows every track"),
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
  await openGroup("Gene Annotations");
  const refSeqHeader = await expand("NCBI RefSeq");

  // One track goes in on its own.
  await click(labeled("Add RefSeq Curated to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "RefSeq Curated"]));
  expect(savedSets()).toEqual([]);

  // Adding the whole collection groups the new track with the one the session shows.
  await click(
    refSeqHeader?.parentElement?.querySelector(
      '[aria-label="Add all 2 tracks to the session (1 already in session)"]',
    ),
  );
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

it("adds a whole collection from its card without opening it", async () => {
  await openTracksPanel();
  await openGroup("SCREEN");
  // Opening a group loads its collections' tracks, to show what the session has of them.
  const addAll = () => labeled("Add all 5 tracks to the session");
  await vi.waitFor(() => expect(addAll()).not.toBeNull());
  await click(addAll());
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, ...signals]));
});

it("adds both of a collection's tracks of one file from its card", async () => {
  const signal = (title: string, color: string) => ({
    id: crypto.randomUUID(),
    entry: {
      type: "bigwig",
      base: { title, display: "full", height: 50, color },
      config: { url: "https://downloads.wenglab.org/liver.bw" },
    },
  });
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Liver review",
      builtIn: null,
      tracks: [signal("Red liver", "#ff0000"), signal("Blue liver", "#0000ff")],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  await openTracksPanel();
  const addAll = () => labeled("Add all 2 tracks to the session");
  await vi.waitFor(() => expect(addAll()).not.toBeNull());
  await click(addAll());
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual([...startingTitles, "Red liver", "Blue liver"]),
  );
  expect(document.body.textContent).toContain("Added 2 tracks.");
  expect(document.body.textContent).toContain("2 tracks · 2 in session");
});

it("says how many identical copies adding a card's tracks leaves out", async () => {
  const signal = (file: string) => ({
    id: crypto.randomUUID(),
    entry: {
      type: "bigwig",
      base: { title: file, display: "full", height: 50, color: "#ff0000" },
      config: { url: `https://downloads.wenglab.org/${file}.bw` },
    },
  });
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Liver review",
      builtIn: null,
      tracks: [signal("liver"), signal("liver"), signal("lung")],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  await openTracksPanel();
  const label = "Add all 3 tracks to the session (1 identical copy left out)";
  await vi.waitFor(() => expect(labeled(label)).not.toBeNull());
  await click(labeled(label));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "liver", "lung"]));
  expect(document.body.textContent).toContain("Added 2 tracks. 1 identical copy was left out.");
});

it("removes other versions of a track from the session, as the Collections page does", async () => {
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
  await openPanel();

  // One session track shows the cCREs file, so it goes at once; Undo puts it back in its place.
  const ccres = "Human cCREs, all ENCODE biosamples";
  await openGroup("SCREEN");
  await expand("cCREs");
  await click(versionMark(ccres));
  await click(menuItem("Remove from session"));
  await vi.waitFor(() =>
    expect(savedTitles()).toEqual(["Coordinates", "GENCODE 50 basic", "Red GENCODE"]),
  );
  expect(labeled(`Add ${ccres} to the session`)).not.toBeNull();
  expect(document.body.textContent).toContain("Removed Human cCREs from the session.");
  await click(button("Undo"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "Red GENCODE"]));

  // Two show the GENCODE 50 file, so it asks first.
  await openGroup("Gene Annotations");
  await expand("GENCODE");
  await click(button("v50"));
  const question = () => document.querySelector('[role="dialog"]');
  await click(versionMark("GENCODE 50 basic"));
  await click(menuItem("Remove 2 from session"));
  expect(question()?.textContent).toContain("The session shows this file in 2 tracks");

  // The question is about that session: opening another ends it, removing nothing from either.
  const other = server.add("Other", { ...session, tracks: [...session.tracks, copy] });
  await act(async () => route.push(`/browser/${other}`));
  await vi.waitFor(() => expect(question()).toBeNull());
  expect(server.stored.get(other)!.snapshot.tracks).toHaveLength(session.tracks.length + 1);
  await act(async () => route.back());
  await vi.waitFor(() => expect(versionMark("GENCODE 50 basic")).not.toBeNull());
  expect(savedTitles()).toContain("Red GENCODE");

  await click(versionMark("GENCODE 50 basic"));
  await click(menuItem("Remove 2 from session"));
  await click(button("Remove 2 tracks"));
  await vi.waitFor(() => expect(savedTitles()).toEqual(["Coordinates", "Human cCREs"]));
});

it("saves the session's version of a track over a collection's from the panel", async () => {
  const [ccres] = snapshot(createStores("hg38")!).tracks.filter(
    ({ base }) => base.title === "Human cCREs",
  );
  const { id: _id, ...base } = ccres.base;
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Regulation",
      builtIn: null,
      tracks: [
        {
          id: crypto.randomUUID(),
          entry: {
            type: ccres.type,
            base: { ...base, title: "Teal cCREs", color: "#008080" },
            config: ccres.config,
          },
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  await openTracksPanel();
  await expand("Regulation");
  expect(document.body.textContent).toContain("1 track · 1 in session");
  await click(versionMark("Teal cCREs"));
  await click(menuItem("Save the session’s version here"));
  await vi.waitFor(
    () => expect(server.ownCollections()[0].tracks[0].entry.base).toMatchObject(base),
    { timeout: 5_000 },
  );
  expect(labeled("Remove Human cCREs from the session")).not.toBeNull();
  expect(savedTitles()).toEqual(startingTitles);
});

it("lists the user's collections first, and only points to one bigger than a session", async () => {
  const entry = (n: number) => ({
    type: "bigwig",
    base: { title: `Signal ${n}`, display: "full", height: 50, color: "#000000" },
    config: { url: `https://downloads.wenglab.org/signal-${n}.bw` },
  });
  const collection = (name: string, size: number) => ({
    id: crypto.randomUUID(),
    assembly: "hg38",
    name,
    builtIn: null,
    tracks: Array.from({ length: size }, (_, n) => ({ id: crypto.randomUUID(), entry: entry(n) })),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  const small = collection("Liver review", 2);
  const big = collection("Donor panel", 51);
  server.collections = [small, big];
  await openTracksPanel();

  // My collections shows first, with the user's collections as cards.
  await vi.waitFor(() => expect(document.body.textContent).toContain("Liver review2 tracks"));
  expect(labeled("Add all 2 tracks to the session")).not.toBeNull();

  // More tracks than a session holds can't be added here, so the card points to its page.
  expect(labeled("Too many tracks to add here")).not.toBeNull();
  await expand("Donor panel");
  expect(document.body.textContent).toContain("Too many tracks to list here.");
  expect(labeled("Add Signal 0 to the session")).toBeNull();
  expect(pageLink("Donor panel")?.getAttribute("href")).toBe(`/collections/${big.id}`);

  await expand("Liver review");
  await click(labeled("Add Signal 1 to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, "Signal 1"]));
  expect(document.body.textContent).toContain("2 tracks · 1 in session");
});

it("gives each collection the icon the Collections page gives it", async () => {
  const empty = {
    id: crypto.randomUUID(),
    assembly: "hg38",
    name: "Empty review",
    builtIn: null,
    tracks: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  server.collections = [empty];
  await openTracksPanel();
  // A card's icon is in its header, the button that opens it.
  const iconOf = async (name: string) => {
    const header = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('[aria-expanded="false"]')].find((element) =>
        element.textContent?.startsWith(name),
      );
      expect(found).toBeDefined();
      return found!;
    });
    return header
      .querySelector("svg[data-testid]:not([data-testid^='KeyboardArrow'])")
      ?.getAttribute("data-testid");
  };
  expect(await iconOf("Empty review")).toBe("LayersOutlinedIcon");
  expect(await iconOf("My custom tracks")).toBe("InboxOutlinedIcon");
  expect(await iconOf("Default tracks")).toBe("StarOutlineIcon");
  await openGroup("Gene Annotations");
  expect(await iconOf("GENCODE")).toBe("LayersIcon");
});

it("links every collection and Library group to the Collections page", async () => {
  await openTracksPanel();

  await openGroup("MOHD");
  expect(pageLink("MOHD")?.getAttribute("href")).toBe("/collections/library/mohd");
  await expand("MOHD RNA");
  expect(pageLink("MOHD RNA")?.getAttribute("href")).toBe("/collections/library/mohd/mohd-rna");
  await openGroup("SCREEN");
  await expand("Aggregate signals");
  expect(pageLink("Aggregate signals")?.getAttribute("href")).toBe(
    "/collections/library/screen/encode-aggregate-signals",
  );

  // MOHD RNA holds more tracks than a session, so it says what it holds instead of listing them.
  await openGroup("MOHD");
  await expand("MOHD RNA");
  expect(document.body.textContent).toContain("Stranded RNA-seq signal");
  expect(document.body.textContent).toContain("Too many tracks to list here.");
  expect(labeled("Too many tracks to add here")).not.toBeNull();
  expect(document.querySelector('[aria-label^="Add MOHD_"]')).toBeNull();

  await click(pageLink("MOHD RNA"));
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna");
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD RNA"));
  // The tree's groups start closed, but the one holding the collection opens to show it.
  const group = (name: string) =>
    [...document.querySelectorAll('[role="treeitem"][aria-expanded]')].find(
      (item) => item.querySelector(".MuiTreeItem-label")?.textContent === name,
    );
  expect(group("MOHD")?.getAttribute("aria-expanded")).toBe("true");
  expect(group("SCREEN")?.getAttribute("aria-expanded")).toBe("false");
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

it("searches a big Library collection's tracks, and links to it searched when it finds too many", async () => {
  await openTracksPanel();
  await showTab("Library");

  // The search looks through a big collection's tracks too, on the server, and lists what it
  // finds when a session could take it.
  await search("MOHD_ER100001");
  await vi.waitFor(() => expect(document.body.textContent).toContain("4 of 3688 tracks match"));
  const plus = "RNA MOHD_ER100001 Signal file all reads, plus strand";
  await click(labeled(`Add ${plus} to the session`));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, plus]));
  expect(document.body.textContent).not.toContain("Aggregate signals");

  // One that finds more than a session holds links to the collection, searched the same way.
  await search("MOHD RNA plus");
  await vi.waitFor(() => expect(document.body.textContent).toContain("too many to list here"));
  expect(labeled("Too many tracks to add here")).not.toBeNull();
  await click(pageLink("MOHD RNA"));
  expect(route.pathname()).toBe("/collections/library/mohd/mohd-rna");
  expect(route.search()).toBe("search=MOHD+RNA+plus");
  await vi.waitFor(() => expect(document.querySelector("main h2")?.textContent).toBe("MOHD RNA"));
  expect(document.querySelector<HTMLInputElement>('main input[type="search"]')?.value).toBe(
    "MOHD RNA plus",
  );
});

it("lists a Library collection the search finds by name alone as it is unsearched", async () => {
  await openTracksPanel();
  await showTab("Library");

  // No track holds "signals", but Aggregate signals' name does, so it shows, closed, as unsearched.
  await search("signals");
  await vi.waitFor(() => expect(labeled("Searching the Library")).toBeNull());
  expect(document.body.textContent).toContain("Aggregate signals5 tracks");
  // It loads its tracks once opened, and its link opens it unsearched, as searched it shows none.
  await expand("Aggregate signals");
  expect(labeled(`Add ${dnase} to the session`)).not.toBeNull();
  expect(pageLink("Aggregate signals")?.getAttribute("href")).toBe(
    "/collections/library/screen/encode-aggregate-signals",
  );
});

it("searches the Library once more when the server is busy, then says it couldn't", async () => {
  await openTracksPanel();
  await showTab("Library");

  server.busyLibrarySearches = 1;
  await search("v40 comprehensive");
  await vi.waitFor(
    () => expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull(),
    { timeout: 3000 },
  );
  expect(server.busyLibrarySearches).toBe(0);

  server.busyLibrarySearches = 2;
  await search("dnase aggregate");
  await vi.waitFor(
    () => expect(document.body.textContent).toContain("Couldn’t search the Library."),
    { timeout: 3000 },
  );
  expect(server.busyLibrarySearches).toBe(0);
  await click(button("Try again"));
  await vi.waitFor(() => expect(document.body.textContent).toContain("1 of 5 tracks match"));
});

it("searches both tabs, pointing to the other when one finds nothing, and adds what it finds", async () => {
  await openTracksPanel();

  // A search looks through Library collections nobody opened yet. The user has no collections,
  // so My collections finds nothing and offers the Library's matches.
  await search("v40 comprehensive");
  await vi.waitFor(() => expect(button("See 1 in Library")).toBeDefined());
  expect(document.body.textContent).toContain("0 in My collections · 1 in Library");
  await click(button("See 1 in Library"));
  expect(labeled("Add GENCODE 40 comprehensive to the session")).not.toBeNull();
  expect(document.body.textContent).not.toContain("Aggregate signals");

  // Every word must match, wherever it is; adding a collection the search found adds only the
  // tracks that match.
  await search("dnase aggregate");
  // Until the Library answers, the last search's results stay, dimmed, and take no clicks.
  await vi.waitFor(() => expect(document.body.textContent).toContain("1 of 5 tracks match"));
  expect(document.querySelector('[role="tabpanel"] [inert]')).toBeNull();
  await click(labeled("Add 1 matching track to the session"));
  await vi.waitFor(() => expect(savedTitles()).toEqual([...startingTitles, dnase]));

  // Finding nothing anywhere offers to clear the search.
  await search("H3K27me9");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "No tracks in My collections or the Library match “H3K27me9”.",
    ),
  );
  await click(button("Clear search"));
  expect(document.body.textContent).not.toContain("in My collections ·");
  expect(document.body.textContent).toContain("Gene Annotations4 collections");
});

/** Opens the save dialog, once the collections it lists have loaded. */
async function openSaveDialog() {
  await vi.waitFor(() => expect(button("Save session tracks")).toHaveProperty("disabled", false));
  await click(button("Save session tracks"));
}

/** Choose where the save dialog saves to. */
async function chooseCollection(name: string) {
  await act(async () =>
    document
      .querySelector('[role="dialog"] [role="combobox"]')!
      .dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })),
  );
  await click(
    [...document.querySelectorAll('[role="option"]')].find((option) => option.textContent === name),
  );
}

it("saves copies of the session's file tracks to My custom tracks", async () => {
  await openTracksPanel();

  await openSaveDialog();
  // The ruler has no file to save.
  expect(labeled("Coordinates")).toBeNull();
  await click(button("Save 2 tracks"));

  const saved = () => server.collections.find(({ builtIn }) => builtIn === "customTracks")!;
  await vi.waitFor(() => expect(saved().tracks).toHaveLength(2));
  expect(saved()).toMatchObject({
    tracks: [
      { entry: { type: "gene", base: { title: "GENCODE 50 basic" } } },
      { entry: { type: "ccre-bigbed", base: { title: "Human cCREs" } } },
    ],
  });
  // Copies of Library tracks keep no link to the Library: tracks pair by file.
  for (const track of saved().tracks)
    expect(Object.keys(track).toSorted()).toEqual(["entry", "id"]);
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("My custom tracks2 tracks · 2 in session"),
  );
  expect(document.body.textContent).toContain("Added 2 tracks to My custom tracks");
  await expand("My custom tracks");
  expect(pageLink("My custom tracks")?.getAttribute("href")).toBe(`/collections/${saved().id}`);

  // The panel's messages share the page's one notice, so an add replaces the save's Undo offer
  // instead of stacking over it.
  await openGroup("SCREEN");
  await expand("Aggregate signals");
  await click(labeled(`Add ${dnase} to the session`));
  await vi.waitFor(() => expect(document.body.textContent).toContain(`Added ${dnase}.`));
  await vi.waitFor(() =>
    expect(document.body.textContent).not.toContain("Added 2 tracks to My custom tracks"),
  );
});

it("saves over the tracks a collection already has, only when asked", async () => {
  await openTracksPanel();
  await openSaveDialog();
  const replace = () =>
    [...document.querySelectorAll("label")]
      .find((label) => label.textContent === "Replace the tracks already there")
      ?.querySelector("input");
  // My custom tracks holds nothing to replace yet, and a new collection never does.
  expect(replace()).toBeUndefined();

  await chooseCollection("Default tracks");
  expect(replace()).toHaveProperty("checked", false);
  await click(replace());
  expect(document.body.textContent).toContain("The 2 tracks there go to Recently deleted.");
  // Replacing was for that collection, so choosing another one and coming back starts it off.
  await chooseCollection("New collection…");
  expect(replace()).toBeUndefined();
  await chooseCollection("Default tracks");
  expect(replace()).toHaveProperty("checked", false);

  await click(replace());
  await click(
    [...document.querySelectorAll('[role="dialog"] label')]
      .find((label) => label.textContent === "GENCODE 50 basic")
      ?.querySelector("input"),
  );
  await click(button("Save 1 track"));
  await vi.waitFor(() => expect(server.builtInTitles("defaultTracks")).toEqual(["Human cCREs"]));
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain(
      "Replaced the tracks in Default tracks with Human cCREs",
    ),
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
    if (input.endsWith("/tracks")) await held;
    return serve(input, init);
  });
  const dialog = () => document.querySelector('[role="dialog"]');

  await openSaveDialog();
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
  expect(server.builtInTitles("customTracks")).toHaveLength(2);
});
