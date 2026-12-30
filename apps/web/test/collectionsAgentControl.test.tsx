// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { expandTrackGridGroup, route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { defaultHeight } from "../features/browser/trackModules";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";
import { trackFiles } from "./trackFiles.mts";

// Kept apart from remoteControl.test.tsx: the Collections page adds enough CSS rules that jsdom's
// getComputedStyle slows down for every test after it in the same file, past their time limits.

// EventSource and fetch are the external boundaries. The session, remote control, and UI are real.
class Stream extends EventTarget {
  static opened: Stream[] = [];
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = new URL(url, "http://localhost").pathname;
    if (this.url.endsWith("/commands")) Stream.opened.push(this);
  }
  close() {}
  send(command: object) {
    this.dispatchEvent(new MessageEvent("command", { data: JSON.stringify(command) }));
  }
}

let server: SessionServer;
let probe: Probe | undefined;
let alpha: string;

const heading = () => document.querySelector("h1")?.textContent;
/** The parts the control lock holds: inert and busy, unlike the hidden right panel, which is only inert. */
const lockedParts = () => document.querySelectorAll('[inert][aria-busy="true"]').length;
function click(selector: string) {
  return act(async () => document.querySelector<HTMLElement>(selector)!.click());
}
function control(name: string, commandId: string, params: object = {}) {
  return act(async () =>
    Stream.opened.at(-1)!.send({ commandId, name, expiresAt: Date.now() + 5000, params }),
  );
}
const savedTracks = () => server.stored.get(alpha)!.snapshot.tracks;
const savedTitles = () => savedTracks().map(({ base }) => base.title);
const text = () => document.body.textContent ?? "";
const noticeButton = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>(".MuiSnackbar-root button")].find(
    (button) => button.textContent === label,
  );

const treeItem = (name: string) =>
  vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((each) =>
      each.querySelector(".MuiTreeItem-label")?.textContent.startsWith(name),
    );
    expect(found).toBeDefined();
    return found!;
  });

/**
 * Opens a Library collection on the Collections page and waits for `firstTrack`. Library groups
 * start closed; the group's arrow opens it without showing its own page.
 */
async function openLibraryCollection(group: string, name: string, firstTrack: string) {
  await click('nav a[aria-label="Collections"]');
  const groupItem = await treeItem(group);
  await act(async () =>
    groupItem.querySelector<HTMLElement>(".MuiTreeItem-iconContainer")!.click(),
  );
  const item = await treeItem(name);
  await act(async () => item.querySelector<HTMLElement>(".MuiTreeItem-content")!.click());
  if (name === "GENCODE") await expandTrackGridGroup("v40");
  await vi.waitFor(() =>
    expect(document.querySelector(`[aria-label="Actions for track ${firstTrack}"]`)).toBeTruthy(),
  );
}

/** A track's In session toggle on the Collections page, by its label. */
const toggle = (title: string, label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="row"]')]
    .find(
      (row) =>
        row.querySelector(`[aria-label="Actions for track ${title}"]`) ||
        row.textContent.includes(title),
    )
    ?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

/** Chooses to remove both of the session's other versions of a track, from the track's mark. */
async function removeVersions(within: ParentNode, title: string) {
  const mark = await vi.waitFor(() => {
    const found = within.querySelector<HTMLElement>(
      `[aria-label="The session shows 2 other versions of ${title}"]`,
    );
    expect(found).toBeTruthy();
    return found!;
  });
  await act(async () => mark.click());
  const remove = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent === "Remove 2 from session",
  );
  await act(async () => remove!.click());
}

beforeEach(async () => {
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
  server = installSessionServer();
  stubLayout();
  alpha = server.add("Alpha", snapshot(createStores("hg38")!));
  server.remoteControl.set("user_alice", true);
  route.reset(`/browser/${alpha}`);
  probe = await renderWithProbe(<WorkspaceApp />);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await vi.waitFor(() => expect(Stream.opened).toHaveLength(1));
});

afterEach(() => {
  probe?.unmount();
  probe = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps collection tracks out of the session while an agent holds control", async () => {
  await control("take_control", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e21");
  await vi.waitFor(() => expect(lockedParts()).toBeGreaterThan(0));

  // The browser's Tracks panel adds to the session, so it locks with the browser.
  await click('nav[aria-label="Workspace"] button[aria-label="Add tracks"]');
  await vi.waitFor(() =>
    expect(document.querySelector('#left-panel [inert][aria-busy="true"]')?.textContent).toContain(
      "Save session tracks",
    ),
  );

  // The Collections page still lists tracks, but adds and removes none.
  await click('nav a[aria-label="Collections"]');
  const gencode40 = "GENCODE 40 comprehensive";
  // Library groups start closed: open Gene Annotations, then GENCODE.
  for (const name of ["Gene Annotations", "GENCODE"]) {
    const item = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((each) =>
        each.querySelector(".MuiTreeItem-label")?.textContent.startsWith(name),
      );
      expect(found).toBeDefined();
      return found!;
    });
    await act(async () => item.querySelector<HTMLElement>(".MuiTreeItem-content")!.click());
  }
  await expandTrackGridGroup("v40");
  await vi.waitFor(() => expect(toggle(gencode40, "Agent has control")?.disabled).toBe(true));

  await control("release_control", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e22");
  await vi.waitFor(() =>
    expect(toggle(gencode40, `Add ${gencode40} to the session`)?.disabled).toBe(false),
  );
});

it("leaves the session as it is when Undo comes after an agent takes control", async () => {
  const gencode40 = "GENCODE 40 comprehensive";
  await openLibraryCollection("Gene Annotations", "GENCODE", gencode40);
  await act(async () => toggle(gencode40, `Add ${gencode40} to the session`)!.click());
  await vi.waitFor(() => expect(savedTitles()).toContain(gencode40));

  // The notice sits outside the lock, so its Undo has to check for itself.
  await control("take_control", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e23");
  await vi.waitFor(() => expect(toggle(gencode40, "Agent has control")?.disabled).toBe(true));
  await act(async () => noticeButton("Undo")!.click());
  await vi.waitFor(() =>
    expect(text()).toContain("An agent has control of the session, so it stays as it is."),
  );
  expect(savedTitles()).toContain(gencode40);
});

it("stops an open version menu from changing the session once an agent takes control", async () => {
  const gencode50 = "GENCODE 50 basic";
  await openLibraryCollection("Gene Annotations", "GENCODE", "GENCODE 40 comprehensive");
  await expandTrackGridGroup("v50");
  const before = savedTracks();
  await click(`[aria-label^="The session shows another version of ${gencode50}"]`);
  const items = () =>
    [...document.querySelectorAll('[role="menuitem"]')].map((item) => [
      item.textContent,
      item.getAttribute("aria-disabled") === "true",
    ]);
  expect(items()).toEqual([
    ["Switch to this version", false],
    ["Add as another track", false],
    ["Remove from session", false],
  ]);
  await control("take_control", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e29");
  await vi.waitFor(() =>
    expect(items()).toEqual([
      ["Switch to this version", true],
      ["Agent has control", true],
      ["Remove from session", true],
    ]),
  );
  expect(savedTracks()).toEqual(before);
});

it("puts back no track the session shows the same version of again", async () => {
  const url = "https://example.org/liver.bw";
  const showing = () => savedTracks().filter(({ config }) => config.url === url);
  const title = "Red liver";
  const color = "#ff0000";
  server.collections = [
    {
      id: crypto.randomUUID(),
      assembly: "hg38",
      name: "Liver study",
      builtIn: null,
      tracks: [
        {
          id: crypto.randomUUID(),
          entry: {
            type: "bigwig",
            base: { title, color, display: "full", height: defaultHeight("bigwig") },
            config: { url },
          },
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  await click('nav a[aria-label="Collections"]');
  const item = await treeItem("Liver study");
  await act(async () => item.querySelector<HTMLElement>(".MuiTreeItem-content")!.click());
  await vi.waitFor(() => expect(toggle(title, `Add ${title} to the session`)).toBeTruthy());
  await act(async () => toggle(title, `Add ${title} to the session`)!.click());
  await vi.waitFor(() => expect(showing()).toHaveLength(1));
  await act(async () => toggle(title, `Remove ${title} from the session`)!.click());
  await vi.waitFor(() => expect(showing()).toHaveLength(0));

  // The same version comes back as a new track, with no notice to replace the removal's.
  server.files.set(url, trackFiles.bigWig);
  await control("add_tracks_from_urls", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e24", {
    tracks: [{ url, type: "bigwig", title, color }],
  });
  await vi.waitFor(() => expect(showing()).toHaveLength(1));
  await act(async () => noticeButton("Undo")!.click());
  await vi.waitFor(() =>
    expect(text()).toContain("The session shows those tracks again, so it stays as it is."),
  );
  expect(showing()).toHaveLength(1);
});

it("asks about removing the tracks the session shows when it is confirmed", async () => {
  const dnase = "Aggregate DNase, all ENCODE biosamples";
  const url = "https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw";
  const showing = () => savedTracks().filter(({ config }) => config.url === url);
  const question = () => document.querySelector('[role="dialog"]')?.textContent ?? "";
  server.files.set(url, trackFiles.bigWig);
  await openLibraryCollection("SCREEN", "Aggregate signals", dnase);
  // Two other versions of the Library's track, with the names their file gives them.
  await control("add_tracks_from_urls", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e25", {
    tracks: [
      { url, type: "bigwig" },
      { url, type: "bigwig" },
    ],
  });
  await vi.waitFor(() => expect(showing()).toHaveLength(2));
  await removeVersions(document, dnase);
  expect(question()).toContain("The session shows this file in 2 tracks");

  // Another track for the file arrives while the question is open, so it asks about all three.
  await control("add_tracks_from_urls", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e26", {
    tracks: [{ url, type: "bigwig" }],
  });
  await vi.waitFor(() => expect(question()).toContain("The session shows this file in 3 tracks"));
  const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (button) => button.textContent === "Remove 3 tracks",
  );
  await act(async () => confirm!.click());
  await vi.waitFor(() => expect(showing()).toHaveLength(0));
});

it("asks in the Tracks panel about removing the tracks the session shows when it is confirmed", async () => {
  const dnase = "Aggregate DNase, all ENCODE biosamples";
  const url = "https://downloads.wenglab.org/DNAse_All_ENCODE_MAR20_2024_merged.bw";
  const showing = () => savedTracks().filter(({ config }) => config.url === url);
  const question = () => document.querySelector('[role="dialog"]')?.textContent ?? "";
  const labeled = (label: string) =>
    document.querySelector<HTMLElement>(`#left-panel [aria-label="${label}"]`);
  async function expand(name: string) {
    const header = await vi.waitFor(() => {
      const found = [
        ...document.querySelectorAll<HTMLElement>('#left-panel [aria-expanded="false"]'),
      ].find((element) => element.textContent?.startsWith(name));
      expect(found).toBeDefined();
      return found!;
    });
    await act(async () => header.click());
    await vi.waitFor(() => expect(labeled(`Loading ${name}`)).toBeNull());
  }
  server.files.set(url, trackFiles.bigWig);
  await click('nav[aria-label="Workspace"] button[aria-label="Add tracks"]');
  // The Library tab lists its groups, which open to their collections.
  const press = (selector: string, text: string) =>
    act(async () =>
      [...document.querySelectorAll<HTMLElement>(selector)]
        .find((element) => element.textContent?.startsWith(text))!
        .click(),
    );
  await press('#left-panel [role="tab"]', "Library");
  await press('#left-panel [role="tabpanel"] button', "SCREEN");
  await expand("Aggregate signals");
  await control("add_tracks_from_urls", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e27", {
    tracks: [
      { url, type: "bigwig" },
      { url, type: "bigwig" },
    ],
  });
  await vi.waitFor(() => expect(showing()).toHaveLength(2));
  await removeVersions(document.querySelector("#left-panel")!, dnase);
  expect(question()).toContain("The session shows this file in 2 tracks");

  // Another track for the file arrives while the question is open, so it asks about all three.
  await control("add_tracks_from_urls", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e28", {
    tracks: [{ url, type: "bigwig" }],
  });
  await vi.waitFor(() => expect(question()).toContain("The session shows this file in 3 tracks"));
  const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (button) => button.textContent === "Remove 3 tracks",
  );
  await act(async () => confirm!.click());
  await vi.waitFor(() => expect(showing()).toHaveLength(0));
});
