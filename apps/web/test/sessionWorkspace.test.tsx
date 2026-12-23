// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { clerk, route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { useRemoteControl } from "../features/mcp/RemoteControlProvider";
import { useHoldSession } from "../features/sessions/SessionProvider";
import { snapshot } from "../features/sessions/storeSnapshot";
import { saveTabs } from "../shared/workspace/panels/savedPanels";
import { installSessionServer, type SessionServer } from "./sessionServer";

// The workspace composition, session owner, autosave, panels, and browser are real.
// Next routing, Clerk's hooks, and `fetch` are replaced; see workspaceApp.tsx and sessionServer.ts.

let server: SessionServer;
let probe: Probe | undefined;
/** The app `visit` is mounting, or last mounted. */
let mounting: Promise<Probe> | undefined;

const defaults = () => snapshot(createStores("hg38")!);
const tabTitles = () =>
  [...document.querySelectorAll('#right-panel [role="tab"]')].map((tab) => tab.textContent);
/** Opens the settings of the track set titled `title` in a right panel tab, from its menu. */
async function openTrackSetSettings(title: string) {
  await act(async () =>
    document
      .querySelector(`[aria-label="Actions for track set ${title}"]`)!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true })),
  );
  await click(document.querySelector(`[aria-label="Settings for track set ${title}"]`));
}
const text = () => document.body.textContent ?? "";
const heading = () => document.querySelector("h1")?.textContent;
const region = () =>
  document.querySelector('[aria-label^="Edit region"]')?.getAttribute("aria-label");
const sessionLoads = () => server.requests.filter(({ method, id }) => method === "GET" && id);
const sessionNames = () =>
  [...document.querySelectorAll('[role="presentation"] nav a .MuiListItemText-primary')].map(
    (name) => name.textContent,
  );
function click(element: Element | null | undefined) {
  if (!element) throw new Error("Nothing to click");
  return act(async () => (element as HTMLElement).click());
}
/** Open the session menu beside the title, unless it is open. */
async function openSessions() {
  if (button("Session menu")?.getAttribute("aria-expanded") !== "true")
    await click(button("Session menu"));
}
/** The open actions menu's item named `label`. */
const actionItem = (label: string) => withText('[role="menu"] [role="menuitem"]', label);
/** The offer to undo a deletion, with its button's label. */
const offer = () => document.querySelector(".MuiSnackbar-root")?.textContent;
/** Press Escape on Undo, which dismisses the offer to undo a deletion. */
const pressEscape = () =>
  act(async () => {
    withText(".MuiSnackbar-root button", "Undo")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
/** Delete the session named `name` from its actions menu in the session menu. */
async function deleteSession(name: string) {
  await click(button(`Actions for session ${name}`));
  await click(actionItem("Delete"));
}
const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="presentation"] [role="button"]')].find(
    (item) => item.textContent === label,
  );
async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** A link named `name`, or the session menu's link to the session named `name`. */
const link = (name: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>("a")].find(
    (a) =>
      a.textContent === name || a.querySelector(".MuiListItemText-primary")?.textContent === name,
  );
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
/** The side bar's button named `label`, which shows or hides a left panel on its page. */
const railButton = (label: string) =>
  document.querySelector<HTMLButtonElement>(
    `nav[aria-label="Workspace"] button[aria-label="${label}"]`,
  );
const launcherEntries = () =>
  [...document.querySelectorAll('#right-panel [role="menuitem"]')].map((item) => item.textContent);
const leftPanelTitle = () => document.querySelector("#left-panel h2")?.textContent;
const newSessionForm = () => document.querySelector('form[aria-label="New session"]');
const withText = (selector: string, content: string) =>
  [...document.querySelectorAll(selector)].find((element) => element.textContent === content);
const savedMode = (id: string) => server.stored.get(id)!.snapshot.browser.selectionMode;
const isPressed = (label: string) => button(label)?.getAttribute("aria-pressed") === "true";
const pendingPut = () => vi.waitFor(() => expect(server.requests.at(-1)?.method).toBe("PATCH"));
function closeTab() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
async function account(action: string) {
  await click(button("Account"));
  await click(withText('[role="menuitem"]', action));
}

async function visit(pathname: string) {
  route.reset(pathname);
  mounting = renderWithProbe(<WorkspaceApp />);
  probe = await mounting;
}

/**
 * Loads `pathname` again, in the same tab, a new one, or a duplicated tab (which copies the live
 * tab's `sessionStorage` without unloading it). A test that times out keeps running after the next
 * one starts, so `signal` stops it here, before it unmounts or mounts that test's app.
 */
async function reload(
  pathname: string,
  signal: AbortSignal,
  { newTab = false, duplicate = false } = {},
) {
  signal.throwIfAborted();
  if (!newTab && !duplicate) window.dispatchEvent(new Event("pagehide"));
  const copied = duplicate
    ? Array.from({ length: sessionStorage.length }, (_, index) => {
        const key = sessionStorage.key(index)!;
        return [key, sessionStorage.getItem(key)!] as const;
      })
    : undefined;
  probe?.unmount();
  if (newTab || duplicate) sessionStorage.clear();
  for (const [key, value] of copied ?? []) sessionStorage.setItem(key, value);
  await visit(pathname);
}

beforeEach(() => {
  server = installSessionServer();
  // Remote control has its own suite; these sessions run without an agent connection.
  server.remoteControl.set("user_alice", false);
  stubLayout();
});

afterEach(async () => {
  // A test that timed out may still be mounting its app. Unmount it once it has.
  (await mounting?.catch(() => undefined))?.unmount();
  mounting = undefined;
  probe?.unmount();
  probe = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// The longest workspace flow, and the first in this file; under CI load it nears the 5 s default.
it("creates a session, saves edits, and keeps it open across workspace pages", async () => {
  const errors = vi.spyOn(console, "error");
  await visit("/browser");
  expect(heading()).toBe("No session open");
  expect(text()).toContain("Open a recent session or create one from the menu beside the title.");
  await openSessions();
  await vi.waitFor(() => expect(text()).toContain("No saved sessions yet."));

  // New session opens a form in the menu asking for a name and an assembly, starting at the
  // only supported one. The left panel stays as it was.
  await click(menuItem("New session"));
  expect(document.querySelector('[role="presentation"] form[aria-label="New session"]')).toBe(
    newSessionForm(),
  );
  expect(leftPanelTitle()).toBe("Genome Browser");
  const name = () => newSessionForm()?.querySelector<HTMLInputElement>("input:not([aria-hidden])");
  await vi.waitFor(() => expect(name()).toBeTruthy());
  expect(name()!.placeholder).toBe("New session");
  expect(document.activeElement).toBe(name());
  expect(newSessionForm()!.querySelector('[role="combobox"]')?.textContent).toBe(
    "Human (GRCh38/hg38)",
  );
  expect(server.writes()).toEqual([]);

  await type(name()!, "Promoter scan");
  await click(withText('form[aria-label="New session"] button', "Create"));
  await vi.waitFor(() => expect(heading()).toBe("Promoter scan"));
  const [id] = server.stored.keys();
  expect(route.pathname()).toBe(`/browser/${id}`);
  // Its Default tracks are copies, with IDs of their own.
  const starting = defaults();
  expect(server.stored.get(id)).toMatchObject({
    name: "Promoter scan",
    snapshot: {
      ...starting,
      tracks: starting.tracks.map((track) => ({
        ...track,
        base: { ...track.base, id: track.type === "ruler" ? "ruler" : expect.any(String) },
      })),
    },
  });
  expect(newSessionForm()).toBeNull();
  await openSessions();
  expect(sessionNames()).toEqual(["Promoter scan"]);

  const before = region();
  await click(button("Pan right"));
  expect(region()).not.toBe(before);
  await click(button("Highlight"));
  await vi.waitFor(() => expect(closeTab()).toBe(false));
  expect(savedMode(id)).toBe("highlight");
  expect(server.stored.get(id)!.snapshot.browser.region).not.toEqual(defaults().browser.region);

  const edited = region();
  await click(document.querySelector('nav a[aria-label="Settings"]'));
  expect(route.pathname()).toBe("/settings");
  await click(document.querySelector('nav a[aria-label="Browser"]'));
  await vi.waitFor(() => expect(route.pathname()).toBe(`/browser/${id}`));
  expect(region()).toBe(edited);
  expect(isPressed("Highlight")).toBe(true);
  expect(sessionLoads()).toEqual([]);
  // Panel children that reset per session must not share a key.
  expect(errors.mock.calls.flat().join("\n")).not.toContain("same key");
}, 15_000);

/** Create a session from the menu beside the title, keeping the form's name and assembly. */
async function createSession() {
  await openSessions();
  await click(menuItem("New session"));
  await click(withText('form[aria-label="New session"] button', "Create"));
}
const storedTitles = () =>
  [...server.stored.values()].map(({ snapshot: { tracks } }) =>
    tracks.map(({ base }) => base.title),
  );

it("starts each session with the ruler, then the user's Default tracks as they are now", async () => {
  await visit("/browser");
  await createSession();
  await vi.waitFor(() =>
    expect(storedTitles()).toEqual([["Coordinates", "GENCODE 50 basic", "Human cCREs"]]),
  );

  // Another tab reorders the tracks and renames one, and adds a second track of its file. New
  // sessions start with every track, both of that file's included.
  server.collections = server.collections.map((collection) => {
    if (collection.builtIn !== "defaultTracks") return collection;
    const [genes, ccres] = collection.tracks;
    const renamed = structuredClone(genes);
    renamed.entry.base.title = "My genes";
    return { ...collection, tracks: [ccres, renamed, { ...genes, id: crypto.randomUUID() }] };
  });
  await createSession();
  await vi.waitFor(() =>
    expect(storedTitles()).toEqual([
      ["Coordinates", "GENCODE 50 basic", "Human cCREs"],
      ["Coordinates", "Human cCREs", "My genes", "GENCODE 50 basic"],
    ]),
  );
  const { tracks, pinnedTrackIds } = [...server.stored.values()][1].snapshot;
  expect(pinnedTrackIds).toEqual([tracks[0].base.id]);
  // The session's tracks are copies, with IDs of their own.
  const collected = server.collections.flatMap((each) => each.tracks.map(({ id }) => id));
  for (const { base } of tracks) expect(collected).not.toContain(base.id);

  // Emptied, it stays empty, and leaves the ruler alone.
  server.collections = server.collections.map((collection) => ({ ...collection, tracks: [] }));
  await createSession();
  await vi.waitFor(() => expect(storedTitles()[2]).toEqual(["Coordinates"]));
});

it("starts a session without the Default tracks it can't show, naming them", async () => {
  await visit("/browser");
  await createSession();
  await vi.waitFor(() => expect(server.stored.size).toBe(1));

  // One tab made the genes a BigBed track while another, still showing them as genes, set a
  // display BigBed lacks. The server keeps both edits.
  server.collections = server.collections.map((collection) => ({
    ...collection,
    tracks: collection.tracks.map((track) =>
      track.entry.type === "gene"
        ? {
            ...track,
            entry: {
              type: "bigbed",
              base: { ...track.entry.base, display: "full" },
              config: { url: track.entry.config.url },
            },
          }
        : track,
    ),
  }));
  await createSession();
  await vi.waitFor(() => expect(storedTitles()[1]).toEqual(["Coordinates", "Human cCREs"]));
  const message =
    "This session started without “GENCODE 50 basic”, whose settings don’t fit its type. Fix or remove it in Default tracks.";
  await vi.waitFor(() => expect(text()).toContain(message));
  expect(route.pathname()).toBe(`/browser/${[...server.stored.keys()][1]}`);
});

it("creates no session when Default tracks can't be read, until trying again works", async () => {
  await visit("/browser");
  server.failCollections = 503;
  await createSession();
  const message = "Could not read your default tracks, so no session was created. Try again.";
  await vi.waitFor(() => expect(text()).toContain(message));
  expect(server.stored.size).toBe(0);
  expect(route.pathname()).toBe("/browser");

  server.failCollections = undefined;
  await createSession();
  await vi.waitFor(() => expect(server.stored.size).toBe(1));
  expect(text()).not.toContain(message);
});

it("opens the session in the URL, from links, and from history", async () => {
  const a = server.add("Alpha", defaults());
  const b = server.add("Beta", {
    ...defaults(),
    browser: { ...defaults().browser, region: { chromosome: "chr2", start: 1000, end: 2000 } },
  });
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await openSessions();
  expect(sessionNames()).toEqual(["Alpha", "Beta"]);

  await click(link("Beta"));
  await vi.waitFor(() => expect(heading()).toBe("Beta"));
  expect(region()).toBe("Edit region chr2:1,001-2,000");
  expect(route.pathname()).toBe(`/browser/${b}`);

  await act(async () => route.back());
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(route.pathname()).toBe(`/browser/${a}`);
});

it("switches and creates sessions from any page, which stays on that page", async () => {
  const a = server.add("Alpha", defaults());
  await visit("/collections");
  expect(heading()).toBe("No session open");
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  await click(link("Alpha"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(route.pathname()).toBe("/collections");

  // Escape closes the form, not the menu, and returns to New session.
  await openSessions();
  await click(menuItem("New session"));
  const name = () => newSessionForm()?.querySelector<HTMLInputElement>("input:not([aria-hidden])");
  await vi.waitFor(() => expect(document.activeElement).toBe(name()));
  await act(async () => {
    name()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  expect(newSessionForm()).toBeNull();
  expect(button("Session menu")?.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement).toBe(menuItem("New session"));

  await click(menuItem("New session"));
  await vi.waitFor(() => expect(name()).toBeTruthy());
  await type(name()!, "Enhancer scan");
  await click(withText('form[aria-label="New session"] button', "Create"));
  await vi.waitFor(() => expect(heading()).toBe("Enhancer scan"));
  expect(route.pathname()).toBe("/collections");
  expect(button("Session menu")?.getAttribute("aria-expanded")).toBe("false");
  const created = [...server.stored.keys()].find((id) => id !== a);
  expect(server.stored.get(created!)).toMatchObject({ name: "Enhancer scan" });

  // All sessions goes to the browser, showing every saved session.
  await openSessions();
  await click(withText('[role="presentation"] button', "All sessions"));
  await vi.waitFor(() => expect(route.pathname()).toBe(`/browser/${created}`));
  expect(leftPanelTitle()).toBe("Sessions");
});

it("reopens the tab's session when a page without one reloads", async ({ signal }) => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await click(document.querySelector('nav a[aria-label="Collections"]'));
  expect(route.pathname()).toBe("/collections");
  expect(heading()).toBe("Alpha");

  // A reload keeps the tab's storage.
  await reload("/collections", signal);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(route.pathname()).toBe("/collections");
});

it("opens no session in a new tab", async ({ signal }) => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const loads = sessionLoads().length;

  await reload("/collections", signal, { newTab: true });
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  expect(heading()).toBe("No session open");
  expect(sessionLoads()).toHaveLength(loads);
});

it("opens no session in a duplicated tab, even after it reloads", async ({ signal }) => {
  server.add("Alpha", defaults());
  await visit("/settings");
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  await click(link("Alpha"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const loads = sessionLoads().length;

  await reload("/settings", signal, { duplicate: true });
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  expect(heading()).toBe("No session open");
  expect(sessionLoads()).toHaveLength(loads);

  // Reloading the duplicated tab still opens no session.
  await reload("/settings", signal);
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  expect(heading()).toBe("No session open");
  expect(sessionLoads()).toHaveLength(loads);
});

it("opens no session when duplicated after returning from the back-forward cache", async ({
  signal,
}) => {
  server.add("Alpha", defaults());
  await visit("/settings");
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  await click(link("Alpha"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const loads = sessionLoads().length;

  // Leaving the page records the handoff; returning from bfcache clears it again.
  window.dispatchEvent(new Event("pagehide"));
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

  await reload("/settings", signal, { duplicate: true });
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  expect(heading()).toBe("No session open");
  expect(sessionLoads()).toHaveLength(loads);
});

it("still reopens the tab's session after two quick reloads while sessions are listing", async ({
  signal,
}) => {
  server.add("Alpha", defaults());
  await visit("/settings");
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  await click(link("Alpha"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  const listing = server.hold("GET");
  await reload("/settings", signal);
  expect(heading()).toBe("No session open");
  // Reload again before the first reload finishes listing saved sessions.
  await reload("/settings", signal);
  listing.release();
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(route.pathname()).toBe("/settings");
});

it("keeps a session deleted since the tab showed it closed, without trying to open it", async ({
  signal,
}) => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const loads = sessionLoads().length;

  server.stored.delete(a);
  await reload("/collections", signal);
  await openSessions();
  await vi.waitFor(() => expect(text()).toContain("No saved sessions yet."));
  expect(heading()).toBe("No session open");
  expect(sessionLoads()).toHaveLength(loads);
});

/** Sessions Alpha, Beta, and Gamma with Alpha open, and a way to hold the open session. */
async function openHeldSessions() {
  const a = server.add("Alpha", defaults());
  const b = server.add("Beta", defaults());
  const c = server.add("Gamma", defaults());
  let hold: (reason: string | undefined) => void = () => {};
  function Holder() {
    const [reason, setReason] = useState<string>();
    hold = setReason;
    useHoldSession(reason);
    return null;
  }
  route.reset(`/browser/${a}`);
  probe = await renderWithProbe(
    <WorkspaceApp>
      <Holder />
    </WorkspaceApp>,
  );
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  act(() => hold("The agent is working."));
  return { a, b, c, hold: (reason: string | undefined) => act(() => hold(reason)) };
}
const switchDialog = () => document.querySelector('[role="dialog"]');
const asked = () =>
  vi.waitFor(() => expect(switchDialog()?.textContent).toContain("The agent is working."));
const answer = (choice: "Stay" | "Switch") => click(withText('[role="dialog"] button', choice));
const dialogClosed = () => vi.waitFor(() => expect(switchDialog()).toBeNull());

it("asks before another session replaces a held one, and stays or switches", async () => {
  const { a, b, hold } = await openHeldSessions();

  await act(async () => route.push(`/browser/${b}`));
  await asked();
  expect(heading()).toBe("Alpha");
  await answer("Stay");
  await dialogClosed();
  expect(route.pathname()).toBe(`/browser/${a}`);
  expect(heading()).toBe("Alpha");

  await act(async () => route.push(`/browser/${b}`));
  await answer("Switch");
  await vi.waitFor(() => expect(heading()).toBe("Beta"));
  await dialogClosed();

  // Every switch while held asks again, including back to a session switched to before.
  await act(async () => route.push(`/browser/${a}`));
  await asked();
  await answer("Switch");
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await act(async () => route.push(`/browser/${b}`));
  await asked();
  expect(heading()).toBe("Alpha");
  await answer("Stay");
  await vi.waitFor(() => expect(route.pathname()).toBe(`/browser/${a}`));

  // Without a hold, a session URL opens at once.
  hold(undefined);
  await act(async () => route.push(`/browser/${b}`));
  await vi.waitFor(() => expect(heading()).toBe("Beta"));
  // The dialog closed by Stay may still be fading out.
  await dialogClosed();
});

it("asks before a new session or a copy replaces a held one", async () => {
  await openHeldSessions();

  await openSessions();
  await click(button("Actions for session Beta"));
  await click(actionItem("Save a copy"));
  await asked();
  await answer("Stay");
  await dialogClosed();
  await openSessions();
  await click(menuItem("New session"));
  await click(withText('form[aria-label="New session"] button', "Create"));
  await asked();
  await answer("Stay");
  expect(heading()).toBe("Alpha");
  expect(server.writes()).toEqual([]);
  await dialogClosed();

  await openSessions();
  await click(button("Actions for session Beta"));
  await click(actionItem("Save a copy"));
  await answer("Switch");
  await vi.waitFor(() => expect(heading()).toBe("Copy of Beta"));
});

it("keeps one question open for the newest request to replace a held session", async () => {
  const { a, b, c, hold } = await openHeldSessions();

  // A newer request takes over the question: one choice replaces the session once.
  await act(async () => route.push(`/browser/${b}`));
  await asked();
  await act(async () => route.push(`/browser/${c}`));
  const loads = sessionLoads().length;
  await answer("Switch");
  await vi.waitFor(() => expect(heading()).toBe("Gamma"));
  expect(sessionLoads().slice(loads)).toMatchObject([{ id: c }]);
  await dialogClosed();

  // Returning to the open session's URL, as with Back, withdraws the question.
  await act(async () => route.push(`/browser/${b}`));
  await asked();
  await act(async () => route.push(`/browser/${c}`));
  await dialogClosed();
  expect(heading()).toBe("Gamma");

  // Once the hold clears, a newer request opens at once and withdraws the question still open.
  await act(async () => route.push(`/browser/${b}`));
  await asked();
  hold(undefined);
  await act(async () => route.push(`/browser/${a}`));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await dialogClosed();
});

it("saves agent preferences from Settings, and discards an unsaved draft", async () => {
  server.agentPreferences.set("user_alice", "Use hg38.");
  await visit("/settings");
  const box = () => document.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden])")!;
  await vi.waitFor(() => expect(box()?.value).toBe("Use hg38."));
  expect(box().getAttribute("aria-describedby")).toBeTruthy();

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      box(),
      "Explain briefly.",
    );
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(withText("button", "Save"));
  await vi.waitFor(() => expect(text()).toContain("Saved"));
  expect(server.agentPreferences.get("user_alice")).toBe("Explain briefly.");

  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      box(),
      "Something else",
    );
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(withText("button", "Discard"));
  expect(box().value).toBe("Explain briefly.");
  expect(server.agentPreferences.get("user_alice")).toBe("Explain briefly.");
});

it("renames the open session from its title and saves the name", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const field = () => document.querySelector<HTMLInputElement>('input[aria-label="Session name"]');
  const keyDown = (key: string) =>
    act(async () => field()!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));

  await click(document.querySelector("h1 button"));
  await type(field()!, "Discarded");
  await keyDown("Escape");
  expect(field()).toBeNull();
  expect(heading()).toBe("Alpha");

  // Leaving the field with a blank name keeps the current one.
  await click(document.querySelector("h1 button"));
  await type(field()!, "   ");
  await act(async () => field()!.blur());
  expect(field()).toBeNull();
  expect(heading()).toBe("Alpha");

  // Entering a blank name keeps the field open with the draft.
  await click(document.querySelector("h1 button"));
  await type(field()!, "   ");
  await keyDown("Enter");
  expect(field()!.value).toBe("   ");
  expect(field()!.getAttribute("aria-invalid")).toBe("true");

  await type(field()!, "Promoter scan");
  expect(field()!.getAttribute("aria-invalid")).toBe("false");
  await keyDown("Enter");
  expect(heading()).toBe("Promoter scan");
  await vi.waitFor(() => expect(server.stored.get(a)!.name).toBe("Promoter scan"));
  expect(server.writes().map(({ method }) => method)).toEqual(["PATCH"]);
});

function saveSessionsByDate() {
  return ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((name, index) => {
    const saved = defaults();
    if (name === "Epsilon") saved.tracks = saved.tracks.slice(0, 1);
    const id = server.add(name, saved);
    server.stored.get(id)!.updatedAt = new Date(Date.UTC(2026, 0, index + 1));
    return id;
  });
}

it("lists the open session and the three most recently saved others", async () => {
  const ids = saveSessionsByDate();
  await visit(`/browser/${ids[0]}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  // The left panel's session card shows the same details from its info button.
  await vi.waitFor(() => expect(button("Session details")).not.toBeNull());
  await click(button("Session details"));
  await vi.waitFor(() =>
    expect(document.querySelector('[role="tooltip"]')?.textContent).toMatch(
      /^Assemblyhg38Modified.+Tracks3 tracks$/,
    ),
  );
  await openSessions();
  expect(sessionNames()).toEqual(["Alpha", "Epsilon", "Delta", "Gamma"]);
  const current = document.querySelector('[role="presentation"] nav [aria-current="page"]');
  expect(current?.querySelector(".MuiListItemText-primary")?.textContent).toBe("Alpha");
  // Its assembly, the time it was saved, then its tracks: Coordinates, GENCODE, and cCREs.
  expect(current?.querySelector(".MuiListItemText-secondary")?.textContent).toMatch(
    /^hg38 • .+ • 3 tracks$/,
  );

  // Below them, All sessions shows the Sessions panel, which lists all five.
  await click(withText('[role="presentation"] button', "All sessions"));
  expect(route.pathname()).toBe(`/browser/${ids[0]}`);
  expect(leftPanelTitle()).toBe("Sessions");
  expect(document.querySelectorAll("#left-panel section li")).toHaveLength(5);
  expect(railButton("Sessions")?.getAttribute("aria-expanded")).toBe("true");
});

it("lists every saved session to search in the left panel, and creates one", async () => {
  const ids = saveSessionsByDate();
  // From another page, Sessions goes to the browser with the Sessions panel shown.
  await visit("/settings");
  await click(document.querySelector('nav a[aria-label="Sessions"]'));
  expect(route.pathname()).toBe("/browser");
  expect(leftPanelTitle()).toBe("Sessions");
  const names = () =>
    [...document.querySelectorAll("#left-panel section nav .MuiListItemText-primary")].map(
      (name) => name.textContent,
    );
  await vi.waitFor(() => expect(names()).toEqual(["Epsilon", "Delta", "Gamma", "Beta", "Alpha"]));
  // Saved long before now, they share one group.
  const groups = () =>
    [...document.querySelectorAll("#left-panel section")].map((section) => [
      section.querySelector("h4")?.textContent,
      section.querySelectorAll("li").length,
    ]);
  expect(groups()).toEqual([["More than a month ago", 5]]);
  // The heading says when each was saved; rows show the assembly and track count.
  expect(
    document.querySelector("#left-panel section .MuiListItemText-secondary")?.textContent,
  ).toBe("hg38 • 1 track");

  const search = document.querySelector<HTMLInputElement>('input[aria-label="Search sessions"]')!;
  await type(search, "ta");
  expect(names()).toEqual(["Delta", "Beta"]);
  await type(search, "zeta");
  expect(names()).toEqual([]);
  expect(text()).toContain("No sessions match “zeta”.");
  await type(search, "");
  // The heading counts the sessions listed.
  expect(document.querySelector("#left-panel h3")?.textContent).toBe("Sessions5");

  // The heading's New session opens the form below it, and Escape closes it.
  const add = button("New session")!;
  await click(add);
  expect(add.getAttribute("aria-expanded")).toBe("true");
  const name = () => newSessionForm()?.querySelector<HTMLInputElement>("input:not([aria-hidden])");
  await vi.waitFor(() => expect(name()).toBeTruthy());
  await act(async () =>
    name()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(newSessionForm()).toBeNull();
  expect(document.activeElement).toBe(add);

  await click(add);
  await type(name()!, "Promoter scan");
  await click(withText('form[aria-label="New session"] button', "Create"));
  await vi.waitFor(() => expect(heading()).toBe("Promoter scan"));
  const created = [...server.stored.keys()].find((id) => !ids.includes(id));
  expect(route.pathname()).toBe(`/browser/${created}`);
  expect(newSessionForm()).toBeNull();
  expect(document.activeElement).toBe(add);

  // The panel stays, and the new session, saved today, heads it.
  expect(leftPanelTitle()).toBe("Sessions");
  await vi.waitFor(() =>
    expect(groups()).toEqual([
      ["Today", 1],
      ["More than a month ago", 5],
    ]),
  );
});

it("deletes every session from the Sessions panel after asking, offering to undo it", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await click(railButton("Sessions"));
  const deleteAll = () =>
    withText("#left-panel button", "Delete all sessions") as HTMLButtonElement | undefined;
  await vi.waitFor(() => expect(deleteAll()?.disabled).toBe(false));
  const confirmation = () => document.querySelector('[role="dialog"]');

  // Cancel keeps them.
  await click(deleteAll());
  expect(confirmation()?.querySelector("h2")?.textContent).toBe("Delete all sessions?");
  await click(withText('[role="dialog"] button', "Cancel"));
  await vi.waitFor(() => expect(confirmation()).toBeNull());
  expect(server.stored.size).toBe(2);

  await click(deleteAll());
  await click(withText('[role="dialog"] button', "Delete all"));
  await vi.waitFor(() => expect(heading()).toBe("No session open"));
  expect(route.pathname()).toBe("/browser");
  expect(text()).toContain("No saved sessions yet.");
  expect(deleteAll()?.disabled).toBe(true);
  // Focus leaves the disabled button for the heading's New session.
  expect(document.activeElement).toBe(button("New session"));
  expect(offer()).toBe("Deleted 2 sessionsUndo");
  expect(server.stored.size).toBe(2);

  // Undo brings both back and reopens the open one.
  await click(withText(".MuiSnackbar-root button", "Undo"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await vi.waitFor(() => expect(deleteAll()?.disabled).toBe(false));
  expect(text()).not.toContain("No saved sessions yet.");

  // Dismissing the offer deletes them.
  await click(deleteAll());
  await click(withText('[role="dialog"] button', "Delete all"));
  await vi.waitFor(() => expect(offer()).toBe("Deleted 2 sessionsUndo"));
  await pressEscape();
  await vi.waitFor(() => expect(server.stored.size).toBe(0));
});

it("deletes every session but the open one from the Sessions panel", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  server.add("Gamma", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await click(railButton("Sessions"));
  const deleteAll = () =>
    withText("#left-panel button", "Delete all sessions") as HTMLButtonElement | undefined;
  await vi.waitFor(() => expect(deleteAll()?.disabled).toBe(false));

  await click(deleteAll());
  await click(withText('[role="dialog"] button', "Delete all but current"));
  await vi.waitFor(() => expect(offer()).toBe("Deleted 2 sessionsUndo"));
  expect(heading()).toBe("Alpha");
  expect(route.pathname()).toBe(`/browser/${a}`);
  await vi.waitFor(() => expect(deleteAll()?.disabled).toBe(false));
  await pressEscape();
  await vi.waitFor(() => expect([...server.stored.keys()]).toEqual([a]));

  // With no other session saved, only deleting all is offered.
  await click(deleteAll());
  expect(withText('[role="dialog"] button', "Delete all but current")).toBeUndefined();
  expect(withText('[role="dialog"] button', "Delete all")).toBeDefined();
});

it("shows and hides the browser's left panels from the side bar", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const hidden = () => document.querySelector("#left-panel")?.hasAttribute("inert");
  // The browser's tools show first, so Browser is pressed and Sessions is not.
  expect(leftPanelTitle()).toBe("Genome Browser");
  expect(railButton("Browser")?.getAttribute("aria-expanded")).toBe("true");
  expect(railButton("Sessions")?.getAttribute("aria-expanded")).toBe("false");

  // Sessions switches the open panel, then hides it.
  await click(railButton("Sessions"));
  expect(leftPanelTitle()).toBe("Sessions");
  expect(railButton("Browser")?.getAttribute("aria-expanded")).toBe("false");
  await click(railButton("Sessions"));
  expect(hidden()).toBe(true);
  expect(railButton("Sessions")?.getAttribute("aria-expanded")).toBe("false");

  // Browser shows its tools again, opening the panel.
  await click(railButton("Browser"));
  expect(hidden()).toBe(false);
  expect(leftPanelTitle()).toBe("Genome Browser");
  // The header's toggle hides whichever panel is shown, and Browser follows it.
  await click(button("Hide left panel"));
  expect(hidden()).toBe(true);
  expect(railButton("Browser")?.getAttribute("aria-expanded")).toBe("false");
});

it("returns to the open session when another cannot be opened", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  await act(async () => route.push(`/browser/${crypto.randomUUID()}`));
  await vi.waitFor(() => expect(route.pathname()).toBe(`/browser/${a}`));
  expect(heading()).toBe("Alpha");
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    "This session was not found. It may have been deleted.",
  );
});

it("offers to retry a session URL that could not be opened", async () => {
  const id = server.add("Alpha", defaults());
  await visit("/browser");
  await openSessions();
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  for (let attempt = 0; attempt < 3; attempt++) server.fail("GET");
  await act(async () => route.push(`/browser/${id}`));
  await vi.waitFor(() => expect(text()).toContain("Try again"), { timeout: 3000 });
  expect(route.pathname()).toBe(`/browser/${id}`);
  expect(heading()).toBe("No session open");
  expect(server.writes()).toEqual([]);

  await click([...document.querySelectorAll("button")].find((b) => b.textContent === "Try again"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
});

it("deletes the open session, offering to undo it, and shows the empty browser", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  await openSessions();
  await deleteSession("Alpha");
  await vi.waitFor(() => expect(route.pathname()).toBe("/browser"));
  expect(heading()).toBe("No session open");
  expect(text()).toContain("Open a recent session or create one from the menu beside the title.");
  // The menu stays open to switch to or create another session.
  expect(button("Session menu")?.getAttribute("aria-expanded")).toBe("true");
  expect(sessionNames()).toEqual(["Beta"]);
  expect(offer()).toBe("Deleted AlphaUndo");
  // The open menu does not hide the offer from screen readers.
  expect(document.querySelector(".MuiSnackbar-root")?.closest('[aria-hidden="true"]')).toBeNull();
  expect(server.stored.has(a)).toBe(true);

  await click(withText(".MuiSnackbar-root button", "Undo"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(route.pathname()).toBe(`/browser/${a}`);
  await openSessions();
  expect(sessionNames()).toEqual(["Alpha", "Beta"]);

  // Dismissing the offer deletes it.
  await deleteSession("Alpha");
  await vi.waitFor(() => expect(offer()).toBe("Deleted AlphaUndo"));
  await pressEscape();
  await vi.waitFor(() => expect(server.stored.has(a)).toBe(false));
  expect(sessionNames()).toEqual(["Beta"]);
});

it("gives Undo focus when deleting a session from the Sessions panel takes away its row", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await click(railButton("Sessions"));
  await vi.waitFor(() => expect(button("Actions for session Beta")).not.toBeNull());

  button("Actions for session Beta")!.focus();
  await click(button("Actions for session Beta"));
  await click(actionItem("Delete"));
  await vi.waitFor(() => expect(offer()).toBe("Deleted BetaUndo"));
  expect(button("Actions for session Beta")).toBeNull();
  const undo = withText(".MuiSnackbar-root button", "Undo");
  expect(document.activeElement).toBe(undo);

  await click(undo);
  await vi.waitFor(() => expect(button("Actions for session Beta")).not.toBeNull());
  // Focus moves to the row Undo brought back, rather than leaving with the offer.
  await vi.waitFor(() => expect(document.activeElement).toBe(button("Actions for session Beta")));
  await vi.waitFor(() => expect(offer()).toBeUndefined());
  expect(document.activeElement).toBe(button("Actions for session Beta"));
});

it("keeps the offer to undo a deletion when Escape cancels something else", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await click(railButton("Sessions"));
  await vi.waitFor(() => expect(button("Actions for session Beta")).not.toBeNull());
  await click(button("Actions for session Beta"));
  await click(actionItem("Delete"));
  await vi.waitFor(() => expect(offer()).toBe("Deleted BetaUndo"));

  // Escape in the New session form closes the form only.
  await click(button("New session"));
  const name = () => newSessionForm()?.querySelector<HTMLInputElement>("input:not([aria-hidden])");
  await vi.waitFor(() => expect(name()).toBeTruthy());
  await act(async () =>
    name()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  expect(newSessionForm()).toBeNull();
  expect(offer()).toBe("Deleted BetaUndo");
  expect(server.writes()).toEqual([]);

  // Escape on the offer dismisses it, which deletes the session.
  await pressEscape();
  await vi.waitFor(() => expect(server.writes().map(({ method }) => method)).toEqual(["DELETE"]));
});

/**
 * A setup unlike the defaults: another region, a saved region, and reordered tracks with
 * the ruler unpinned, since pinned tracks stay on top.
 */
function customized(chromosome: string) {
  const saved = defaults();
  return {
    ...saved,
    browser: {
      ...saved.browser,
      region: { chromosome, start: 1000, end: 2000 },
      highlights: [{ id: "hs2", color: "#ff0000", region: { chromosome, start: 1200, end: 1400 } }],
    },
    tracks: saved.tracks.toReversed(),
    pinnedTrackIds: [],
  };
}

it("copies the open session with its unsaved edits and opens the copy", async () => {
  const alpha = server.add("Alpha", customized("chr2"));
  await visit(`/browser/${alpha}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  // Copy while the edit is still unsaved: both sessions get it.
  const save = server.hold("PATCH");
  await click(button("Highlight"));
  await openSessions();
  await click(button("Actions for session Alpha"));
  await click(actionItem("Save a copy"));
  save.release();
  await vi.waitFor(() => expect(heading()).toBe("Copy of Alpha"));
  const copy = [...server.stored.keys()].find((id) => id !== alpha)!;
  expect(route.pathname()).toBe(`/browser/${copy}`);
  expect(isPressed("Highlight")).toBe(true);
  expect(savedMode(alpha)).toBe("highlight");
  expect(server.stored.get(copy)!.snapshot).toEqual(server.stored.get(alpha)!.snapshot);
  expect(sessionNames()).toEqual(["Copy of Alpha", "Alpha"]);

  // Edits to the copy leave the original alone.
  const original = server.stored.get(alpha)!.snapshot;
  await click(button("Zoom"));
  await vi.waitFor(() => expect(closeTab()).toBe(false));
  expect(savedMode(copy)).toBe("zoom");
  expect(server.stored.get(alpha)!.snapshot).toEqual(original);
});

it("copies a saved session that is not open and opens the copy", async () => {
  const alpha = server.add("Alpha", defaults());
  const beta = server.add("Beta", customized("chr3"));
  await visit(`/browser/${alpha}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  await openSessions();
  await click(button("Actions for session Beta"));
  await click(actionItem("Save a copy"));
  await vi.waitFor(() => expect(heading()).toBe("Copy of Beta"));
  const copy = [...server.stored.keys()].find((id) => id !== alpha && id !== beta)!;
  expect(route.pathname()).toBe(`/browser/${copy}`);
  expect(region()).toBe("Edit region chr3:1,001-2,000");
  expect(server.stored.get(copy)!.snapshot).toEqual(customized("chr3"));
  expect(server.stored.get(beta)).toMatchObject({ name: "Beta", revision: 1 });
});

it.each(["saved elsewhere", "deleted elsewhere"])(
  "moves edits that cannot be saved to a copy when the session was %s",
  async (change) => {
    const alpha = server.add("Alpha", defaults());
    await visit(`/browser/${alpha}`);
    await vi.waitFor(() => expect(heading()).toBe("Alpha"));
    if (change === "saved elsewhere") {
      server
        .hold("PATCH")
        .respond(Response.json({ code: "CONFLICT", message: "Conflict" }, { status: 409 }));
    } else server.stored.delete(alpha);
    const original = server.stored.get(alpha);
    await click(button("Highlight"));
    await vi.waitFor(() => expect(server.writes().at(-1)?.method).toBe("PATCH"));
    await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());

    // An edit made while the copy is created moves to it too.
    const creating = server.hold("POST");
    await openSessions();
    await click(button("Actions for session Alpha"));
    await click(actionItem("Save a copy"));
    await click(button("Zoom"));
    creating.release();
    await vi.waitFor(() => expect(heading()).toBe("Copy of Alpha"));
    const copy = [...server.stored.keys()].find((id) => id !== alpha)!;
    expect(route.pathname()).toBe(`/browser/${copy}`);
    expect(isPressed("Zoom")).toBe(true);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    await vi.waitFor(() => expect(closeTab()).toBe(false));
    expect(savedMode(copy)).toBe("zoom");
    expect(server.stored.get(alpha)).toEqual(original);
  },
);

it("keeps the open session's edits when it cannot be reached to copy it", async () => {
  const alpha = server.add("Alpha", defaults());
  await visit(`/browser/${alpha}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));

  const save = server.hold("PATCH");
  await click(button("Highlight"));
  await openSessions();
  await click(button("Actions for session Alpha"));
  await click(actionItem("Save a copy"));
  await act(async () => save.fail());
  await vi.waitFor(() =>
    expect(text()).toContain("Could not save “Alpha”. Its changes are kept here."),
  );
  expect(heading()).toBe("Alpha");
  expect(isPressed("Highlight")).toBe(true);
  expect(server.stored.size).toBe(1);
  await vi.waitFor(() => expect(closeTab()).toBe(false), { timeout: 3000 });
  expect(savedMode(alpha)).toBe("highlight");
});

it.each(["Sign out", "Manage account"])("saves before Clerk %s", async (action) => {
  const change = action === "Sign out" ? clerk.signOut : clerk.openUserProfile;
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const write = server.hold("PATCH");
  await click(button("Highlight"));
  await account(action);
  await pendingPut();
  expect(change).not.toHaveBeenCalled();

  await act(async () => write.release());
  await vi.waitFor(() => expect(change).toHaveBeenCalledOnce());
  expect(savedMode(a)).toBe("highlight");
  expect(route.pathname()).toBe("/browser");
  expect(closeTab()).toBe(false);
});

it.each(["Sign out", "Manage account"])(
  "keeps Clerk %s waiting until failed edits are saved or discarded",
  async (action) => {
    const change = action === "Sign out" ? clerk.signOut : clerk.openUserProfile;
    const a = server.add("Alpha", defaults());
    await visit(`/browser/${a}`);
    await vi.waitFor(() => expect(heading()).toBe("Alpha"));
    const first = server.hold("PATCH");
    await click(button("Highlight"));
    await account(action);
    await pendingPut();
    await act(async () => first.fail());
    await vi.waitFor(() => expect(text()).toContain("Changes not saved"));

    await click(withText('[role="dialog"] button', "Stay"));
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(heading()).toBe("Alpha");
    expect(isPressed("Highlight")).toBe(true);
    expect(closeTab()).toBe(true);

    const second = server.hold("PATCH");
    await account(action);
    await vi.waitFor(() => expect(server.writes()).toHaveLength(2));
    await act(async () => second.fail());
    await vi.waitFor(() => expect(text()).toContain("Changes not saved"));
    expect(change).not.toHaveBeenCalled();
    await click(withText('[role="dialog"] button', "Discard changes"));
    await vi.waitFor(() => expect(change).toHaveBeenCalledOnce());
    expect(closeTab()).toBe(false);
    expect(server.writes()).toHaveLength(2);
    expect(savedMode(a)).toBe(defaults().browser.selectionMode);
  },
);

it("discards the open session when the account changes elsewhere", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const write = server.hold("PATCH");
  await click(button("Highlight"));
  await pendingPut();
  server.user = "user_bob";
  act(() => clerk.signIn("user_bob"));
  await vi.waitFor(() => expect(heading()).toBe("No session open"));
  expect(closeTab()).toBe(false);
  await act(async () => write.release());
  expect(server.writes()).toHaveLength(1);
});

it("offers to close a session deleted elsewhere without saving its edits", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  server.stored.delete(a);
  await click(button("Highlight"));
  await vi.waitFor(() =>
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "This session was deleted elsewhere. Its changes cannot be saved.",
    ),
  );
  expect(closeTab()).toBe(true);
  await click(withText("button", "Close without saving"));
  await vi.waitFor(() => expect(route.pathname()).toBe("/browser"));
  expect(closeTab()).toBe(false);
});

it("merges an edit with a rename saved elsewhere without conflict", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const status = () => document.querySelector("header output")?.textContent;
  expect(status()).toBe("All changes saved");
  Object.assign(server.stored.get(a)!, { name: "Elsewhere", revision: 2 });
  await click(button("Highlight"));
  await vi.waitFor(() => expect(status()).toBe("All changes saved"));
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(server.stored.get(a)).toMatchObject({ name: "Elsewhere", revision: 3 });
  expect(heading()).toBe("Elsewhere");
  expect(isPressed("Highlight")).toBe(true);
  expect(closeTab()).toBe(false);
});

it("keeps conflict recovery if the server reports CONFLICT, even after another session is deleted", async () => {
  const alpha = server.add("Alpha", defaults());
  const beta = server.add("Beta", defaults());
  const gamma = server.add("Gamma", defaults());
  await visit(`/browser/${alpha}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const status = () => document.querySelector("header output")?.textContent;
  const saveOver = () => withText("button", "Save over it");
  const discard = () => withText("button", "Close without saving");

  server
    .hold("PATCH")
    .respond(Response.json({ code: "CONFLICT", message: "Conflict" }, { status: 409 }));
  await click(button("Highlight"));
  await vi.waitFor(() => expect(status()).toBe("Changed elsewhere"));
  await openSessions();
  await deleteSession("Beta");
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha", "Gamma"]));
  expect(saveOver()).toBeTruthy();
  expect(discard()).toBeTruthy();

  await click(saveOver());
  await vi.waitFor(() => expect(status()).toBe("All changes saved"));
  expect(saveOver()).toBeUndefined();
  expect(discard()).toBeUndefined();
  expect(isPressed("Highlight")).toBe(true);
  expect(closeTab()).toBe(false);
  const saved = savedMode(alpha);

  server
    .hold("PATCH")
    .respond(Response.json({ code: "CONFLICT", message: "Conflict" }, { status: 409 }));
  await click(button("Zoom"));
  await vi.waitFor(() => expect(status()).toBe("Changed elsewhere"));
  await openSessions();
  await deleteSession("Gamma");
  await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  // Deleting Gamma confirms Beta's deletion; Gamma's can still be undone.
  await vi.waitFor(() => expect(server.stored.has(beta)).toBe(false));
  expect(server.stored.has(gamma)).toBe(true);
  expect(saveOver()).toBeTruthy();
  expect(discard()).toBeTruthy();

  await click(discard());
  await vi.waitFor(() => expect(route.pathname()).toBe("/browser"));
  expect(closeTab()).toBe(false);
  expect(savedMode(alpha)).toEqual(saved);
});

it.each(["standalone tracks", "a track set and a standalone track"])(
  "sorts and saves a session with %s by a metadata field",
  async (layout) => {
    const grouped = layout.startsWith("a track set");
    const saved = defaults();
    const tracks = saved.tracks.toReversed().map((track, index) => ({
      ...track,
      metadata: {
        Replicate: 3 - index,
        ...(grouped && index === 2 && { ChildOnly: "hidden from sort options" }),
      },
    }));
    const id = server.add("Alpha", {
      ...saved,
      tracks: grouped ? [tracks[0], tracks[2], tracks[1]] : tracks,
      pinnedTrackIds: [],
      ...(grouped && {
        trackSets: [
          { id: "annotations", title: "Annotations", trackIds: ["ccres", "ruler"], visible: true },
        ],
      }),
    });
    await visit(`/browser/${id}`);
    await vi.waitFor(() => expect(heading()).toBe("Alpha"));
    const titles = () => server.stored.get(id)!.snapshot.tracks.map(({ base }) => base.title);
    expect(titles()).toEqual(
      grouped
        ? ["Human cCREs", "Coordinates", "GENCODE 50 basic"]
        : ["Human cCREs", "GENCODE 50 basic", "Coordinates"],
    );

    await click(withText("button", "Manage tracks"));
    // Manage tracks opens as a right panel tab, not a dialog, and its Sort button shows the sort.
    await click(document.querySelector('#right-panel button[aria-label="Sort tracks"]'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    if (grouped) expect(text()).toContain("Track sets move together");
    const picker = document.querySelector<HTMLInputElement>(
      '#right-panel [role="tabpanel"]:not([inert]) input[role="combobox"]',
    )!;
    await act(async () => {
      picker.focus();
      picker.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    // Each option shows its label, then the kind of value it holds.
    const offered = [...document.querySelectorAll('[role="option"]')];
    expect(offered.map(({ children }) => [...children].map((part) => part.textContent))).toEqual([
      ["Title", "Text"],
      ["Track type", "Text"],
      ["Replicate", "Number"],
    ]);
    const original = titles();
    await click(offered[2]);
    const preview = Array.from(
      document.querySelectorAll('#right-panel [aria-label="Track order preview"] li'),
      (item) => item.textContent,
    );
    expect(preview).toEqual(
      grouped
        ? ["GENCODE 50 basic", "Human cCREs", "Coordinates"]
        : ["Coordinates", "GENCODE 50 basic", "Human cCREs"],
    );
    expect(titles()).toEqual(original);
    await click(withText("button", "Apply order"));
    await vi.waitFor(() => expect(closeTab()).toBe(false));
    expect(titles()).toEqual(preview);
    // The tab stays open beside the sorted browser.
    expect(text()).toContain("Order applied.");
    // Closing it and opening it again starts from the sort last applied.
    await click(document.querySelector('#right-panel [title="Close Manage tracks"]'));
    expect(text()).not.toContain("Apply order");
    await click(withText("button", "Manage tracks"));
    await click(document.querySelector('#right-panel button[aria-label="Sort tracks"]'));
    const priority = [
      ...document.querySelectorAll('[aria-label="Sort priority"] .MuiListItemText-primary'),
    ];
    expect(priority.map((label) => label.textContent)).toEqual(["Replicate"]);
  },
);

it("opens each track's settings in a right panel tab of its own, which closes once the track is removed", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const rightTabs = () =>
    [...document.querySelectorAll('#right-panel [role="tab"]')].map((tab) => tab.textContent);
  const shownTab = () => document.querySelector('#right-panel [role="tabpanel"]:not([inert])');
  const openSettings = async (title: string) => {
    await click(document.querySelector(`button[aria-label="Actions for track ${title}"]`));
    await click(document.querySelector(`button[aria-label="Settings for ${title}"]`));
  };

  // Each opens as a preview, in the shown preview's place, until double-clicking keeps it.
  await openSettings("Human cCREs");
  await openSettings("GENCODE 50 basic");
  expect(rightTabs()).toEqual(["GENCODE 50 basic"]);
  const gencodeTab = withText('#right-panel [role="tab"]', "GENCODE 50 basic")!;
  await act(async () => gencodeTab.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
  await openSettings("Human cCREs");
  await openSettings("GENCODE 50 basic");
  expect(rightTabs()).toEqual(["GENCODE 50 basic", "Human cCREs"]);
  expect(document.querySelector("dialog")).toBeNull();
  expect(document.activeElement?.textContent).toBe("GENCODE 50 basic");
  // The launcher offers the browser's tools, not every track's settings.
  await click(document.querySelector('#right-panel button[aria-label="New tab"]'));
  expect(launcherEntries()).toEqual(["AI Assist", "Download image", "Manage tracks"]);

  await click(withText('#right-panel [role="tab"]', "GENCODE 50 basic"));
  await click(shownTab()?.querySelector('button[aria-label="Remove track"]'));
  expect(rightTabs()).toEqual(["Human cCREs", "New tab"]);
  expect(shownTab()?.querySelector("h2")?.textContent).toBe("Human cCREs");

  // Settings belong to the open session's tracks, so switching sessions closes them.
  await openSessions();
  await click(link("Beta"));
  await vi.waitFor(() => expect(heading()).toBe("Beta"));
  expect(rightTabs()).toEqual(["New tab"]);
});

it("restores a track's feature details tab, which prompts for a feature and closes with the track", async () => {
  const a = server.add("Alpha", defaults());
  // A reload restores the tab, but not the feature, which the browser keeps only while open.
  saveTabs(a, { open: ["details/ccres"], active: "details/ccres", visible: true });
  onTestFinished(() => localStorage.clear());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const shownTab = () => document.querySelector('#right-panel [role="tabpanel"]:not([inert])');
  await vi.waitFor(() =>
    expect(shownTab()?.textContent).toBe("Select a feature in this track to see its details."),
  );
  expect(withText('#right-panel [role="tab"]', "Human cCREs details")).toBeDefined();

  await click(document.querySelector('button[aria-label="Actions for track Human cCREs"]'));
  await click(document.querySelector('button[aria-label="Settings for Human cCREs"]'));
  await click(shownTab()?.querySelector('button[aria-label="Remove track"]'));
  expect(withText('#right-panel [role="tab"]', "Human cCREs details")).toBeUndefined();
});

it("opens Download image as a right panel tab that keeps its choices for each session", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const rightTabs = () =>
    [...document.querySelectorAll('#right-panel [role="tab"]')].map((tab) => tab.textContent);
  const shownTab = () =>
    document.querySelector('#right-panel [role="tabpanel"]:not([inert])')?.textContent;

  // The right panel starts hidden; the tab opens in the launcher's place and shows it.
  await click(withText("button", "Download"));
  expect(rightTabs()).toEqual(["Download image"]);
  // Opening it moves focus there, as opening the dialog did.
  expect(document.activeElement?.textContent).toBe("Download image");
  expect(shownTab()).toContain("Download SVG");
  expect(document.querySelector('[role="dialog"]')).toBeNull();

  // Closing it and opening it again keeps the choices.
  const png = () =>
    document.querySelector<HTMLInputElement>('#right-panel input[type="radio"][value="png"]')!;
  await click(png());
  await click(document.querySelector('#right-panel [title="Close Download image"]'));
  expect(rightTabs()).toEqual(["New tab"]);
  await click(withText("button", "Download"));
  expect(png().checked).toBe(true);
  expect(shownTab()).toContain("Download PNG");

  // The tab downloaded Alpha's browser, so Beta starts without it, and with the usual choices.
  await openSessions();
  await click(link("Beta"));
  await vi.waitFor(() => expect(heading()).toBe("Beta"));
  expect(rightTabs()).toEqual(["New tab"]);
  await click(withText("button", "Download"));
  expect(shownTab()).toContain("Download SVG");
  // The launcher offers it too while a session is open.
  await click(document.querySelector('#right-panel button[aria-label="New tab"]'));
  expect(launcherEntries()).toContain("Download image");

  // Returning to Alpha restores its tabs and the choices made in them.
  await openSessions();
  await click(link("Alpha"));
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  expect(rightTabs()).toEqual(["Download image"]);
  expect(png().checked).toBe(true);
});

it("asks a signed-out user to sign in", async () => {
  server.user = null;
  clerk.signIn(null);
  await visit("/browser");
  await vi.waitFor(() => expect(text()).toContain("Sign in to open and save sessions."));
  await openSessions();
  expect(text()).toContain("Sign in to save sessions.");
  expect(menuItem("New session")?.getAttribute("aria-disabled")).toBe("true");
  // The browser's tools work on an open session, so the launcher offers only AI Assist.
  await click(document.querySelector('button[aria-label="Show right panel"]'));
  expect(launcherEntries()).toEqual(["AI Assist"]);
});

// Session title subscriptions: a region edit changes neither the open session's name nor
// the session list. Acknowledgements only change timestamps, which the closed menu does
// not read. BrowserSessionView and BrowserView show the same stores.
it("budgets session readers for an edit and its save acknowledgement", async () => {
  const id = server.add("Alpha", defaults());
  await visit(`/browser/${id}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const write = server.hold("PATCH");

  const edit = await probe!.measure(async () => {
    const highlight = button("Highlight")!;
    highlight.click();
    await vi.waitFor(() => expect(server.requests.at(-1)?.method).toBe("PATCH"));
  });
  expect(
    edit.pick(
      "SessionSwitcher",
      "SessionTitle",
      "BrowserSessionView",
      "BrowserView",
      "SessionAlert",
      "SaveStatus",
    ),
  ).toMatchInlineSnapshot(`
    {
      "BrowserSessionView": 0,
      "BrowserView": 0,
      "SaveStatus": 1,
      "SessionAlert": 0,
      "SessionSwitcher": 0,
      "SessionTitle": 0,
    }
  `);

  const acknowledgement = await probe!.measure(async () => {
    write.release();
    await vi.waitFor(() => expect(closeTab()).toBe(false));
  });
  expect(
    acknowledgement.pick(
      "BrowserSessionView",
      "BrowserView",
      "SessionSwitcher",
      "SessionTitle",
      "SessionAlert",
      "SaveStatus",
    ),
  ).toMatchInlineSnapshot(`
    {
      "BrowserSessionView": 0,
      "BrowserView": 0,
      "SaveStatus": 1,
      "SessionAlert": 0,
      "SessionSwitcher": 0,
      "SessionTitle": 0,
    }
  `);
});

// The saved names arrive once; the open menu renders to show them.
it("budgets the session menu when saved sessions arrive", async () => {
  server.add("Alpha", defaults());
  const list = server.hold("GET");
  await visit("/browser");
  await openSessions();
  const report = await probe!.measure(async () => {
    list.release();
    await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  });
  expect(report.pick("SessionMenu", "SessionRow")).toMatchInlineSnapshot(`
    {
      "SessionMenu": 1,
      "SessionRow": 1,
    }
  `);
});

function RemoteControlReader() {
  return <p>{useRemoteControl().preference.enabled ? "Enabled" : "Disabled"}</p>;
}

// Switching sessions leaves remote control off, so its readers have no new data.
it("budgets remote-control readers when the open session changes", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  route.reset(`/browser/${a}`);
  probe = await renderWithProbe(
    <WorkspaceApp>
      <RemoteControlReader />
    </WorkspaceApp>,
  );
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await openSessions();
  const report = await probe.measure(async () => {
    link("Beta")!.click();
    await vi.waitFor(() => expect(heading()).toBe("Beta"));
  });
  expect(report.pick("RemoteControlReader")).toMatchInlineSnapshot(`
    {
      "RemoteControlReader": 0,
    }
  `);
});

// Deleting another session updates row controls; the menu renders once to remove its ID.
it("budgets the session menu when another session is deleted", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await openSessions();
  await click(button("Actions for session Beta"));
  const report = await probe!.measure(async () => {
    (actionItem("Delete") as HTMLElement).click();
    await vi.waitFor(() => expect(sessionNames()).toEqual(["Alpha"]));
  });
  expect(report.pick("SessionMenu", "SessionTitle", "BrowserSessionView", "BrowserView"))
    .toMatchInlineSnapshot(`
    {
      "BrowserSessionView": 0,
      "BrowserView": 0,
      "SessionMenu": 1,
      "SessionTitle": 0,
    }
  `);
});

// The new URL mounts its page, still showing the open session; opening then swaps the stores.
it("budgets session readers when the open session changes", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  await openSessions();
  const report = await probe!.measure(async () => {
    link("Beta")!.click();
    await vi.waitFor(() => expect(heading()).toBe("Beta"));
  });
  expect(report.pick("SessionSwitcher", "SessionTitle", "BrowserSessionView", "BrowserView"))
    .toMatchInlineSnapshot(`
    {
      "BrowserSessionView": 2,
      "BrowserView": 2,
      "SessionSwitcher": 1,
      "SessionTitle": 2,
    }
  `);
});

it("saves child sorting from set settings and gutter visibility changes", async () => {
  const id = server.add("Grouped session", {
    ...defaults(),
    trackSets: [
      { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: false },
    ],
    hiddenTrackIds: ["ccres"],
  });
  await visit(`/browser/${id}`);
  await vi.waitFor(() =>
    expect(document.querySelector('[data-track-set-id="annotations"]')).not.toBeNull(),
  );
  expect(document.querySelector('[data-track-id="genes"]')).toBeNull();
  await act(async () =>
    document
      .querySelector('[aria-label="Show track set Annotations"]')!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "ContextMenu", bubbles: true })),
  );
  const settings = document.querySelector('[aria-label="Settings for track set Annotations"]');
  expect(settings).not.toBeNull();
  await act(async () => {
    settings!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  // The settings open in a right panel tab, not a window.
  const settingsTab = '#right-panel [role="tabpanel"]:not([inert])';
  await vi.waitFor(() =>
    expect(document.querySelector(`${settingsTab} h2`)?.textContent).toBe("Annotations"),
  );
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  const direction = [
    ...document.querySelectorAll<HTMLElement>(`${settingsTab} [role="combobox"]`),
  ].find((select) =>
    select
      .getAttribute("aria-labelledby")
      ?.split(" ")
      .some((id) => document.getElementById(id)?.textContent === "Direction"),
  )!;
  await act(async () => direction.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  await click(withText('[role="option"]', "Descending"));
  await click(withText(`${settingsTab} button`, "Sort tracks in set"));
  await vi.waitFor(() =>
    expect(server.stored.get(id)!.snapshot.tracks.map(({ base }) => base.id)).toEqual([
      "ruler",
      "ccres",
      "genes",
    ]),
  );
  await click(document.querySelector('#right-panel [title="Close Annotations"]'));
  await act(async () => {
    document
      .querySelector('[aria-label="Show track set Annotations"]')!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await vi.waitFor(() =>
      expect(server.stored.get(id)!.snapshot.trackSets?.[0].visible).toBe(true),
    );
  });
  expect(document.querySelector('[data-track-id="genes"]')).not.toBeNull();
  expect(document.querySelector('[data-track-id="ccres"]')).toBeNull();
});

it.each(["Remove track set", "Remove from track set"] as const)(
  "restores previously hidden tracks after %s and reopening the session",
  async (action) => {
    const id = server.add("Grouped session", {
      ...defaults(),
      trackSets: [
        { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: true },
      ],
      hiddenTrackIds: ["ccres"],
    });
    const sessionPath = `/browser/${id}`;
    const ccres = () => document.querySelector('[data-track-id="ccres"]');
    await visit(sessionPath);
    await vi.waitFor(() =>
      expect(document.querySelector('[data-track-set-id="annotations"]')).not.toBeNull(),
    );
    expect(ccres()).toBeNull();
    // The set's settings tab is open either way, and goes with the set.
    await openTrackSetSettings("Annotations");
    expect(tabTitles()).toContain("Annotations");
    if (action === "Remove track set") {
      await click(
        document.querySelector(
          '#right-panel [role="tabpanel"]:not([inert]) button[aria-label="Remove track set"]',
        ),
      );
    } else {
      await act(async () =>
        document
          .querySelector('[data-track-drag-handle="genes"]')!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
      );
      await click(withText('[role="menuitem"]', action));
    }
    expect(ccres()).not.toBeNull();
    expect(tabTitles()).not.toContain("Annotations");
    await vi.waitFor(() => {
      const saved = server.stored.get(id)!.snapshot;
      expect(saved.trackSets ?? []).toEqual([]);
      expect(saved.hiddenTrackIds ?? []).toEqual([]);
    });

    probe!.unmount();
    await visit(sessionPath);
    await vi.waitFor(() => expect(ccres()).not.toBeNull());
    expect(document.querySelector('[data-track-set-id="annotations"]')).toBeNull();
  },
);

it("closes a track set's tab when a change from another browser tab removes the set and groups others", async () => {
  // The session's update stream, so the test can announce a save from another browser tab.
  const streams: EventTarget[] = [];
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      onopen = null;
      onerror = null;
      constructor() {
        super();
        streams.push(this);
      }
      close() {}
    },
  );
  const initial = defaults();
  const id = server.add("Grouped session", {
    ...initial,
    trackSets: [
      { id: "annotations", title: "Annotations", trackIds: ["genes", "ccres"], visible: true },
    ],
  });
  await visit(`/browser/${id}`);
  await vi.waitFor(() =>
    expect(document.querySelector('[data-track-set-id="annotations"]')).not.toBeNull(),
  );
  await openTrackSetSettings("Annotations");
  expect(tabTitles()).toContain("Annotations");

  // The other tab removed the set, then grouped two other tracks, which got an id of their own.
  const stored = server.stored.get(id)!;
  const copies = initial.tracks
    .filter(({ base }) => base.id === "genes" || base.id === "ccres")
    .map((track) => ({
      ...track,
      base: { ...track.base, id: `${track.base.id}-copy`, title: `${track.base.title} copy` },
    }));
  stored.snapshot = {
    ...stored.snapshot,
    tracks: [...stored.snapshot.tracks, ...copies],
    trackSets: [
      {
        id: "track-set-0a1b2c3d4e5f",
        title: "Copies",
        trackIds: copies.map(({ base }) => base.id),
        visible: true,
      },
    ],
  };
  stored.revision += 1;
  await act(async () => {
    for (const stream of streams) {
      stream.dispatchEvent(
        new MessageEvent("updated", {
          data: JSON.stringify({ type: "updated", revision: stored.revision }),
        }),
      );
    }
  });
  await vi.waitFor(() =>
    expect(document.querySelector('[aria-label="Actions for track set Copies"]')).not.toBeNull(),
  );
  expect(tabTitles()).not.toContain("Copies");
  expect(tabTitles()).not.toContain("Annotations");
});

// Switching the left panel renders the frame around the browser, not the browser itself.
it("budgets the browser when the side bar switches the left panel", async () => {
  const a = server.add("Alpha", defaults());
  await visit(`/browser/${a}`);
  await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  const report = await probe!.measure(async () => {
    railButton("Sessions")!.click();
    await vi.waitFor(() => expect(leftPanelTitle()).toBe("Sessions"));
  });
  expect(report.pick("SideBar", "SessionSwitcher", "BrowserSessionView", "BrowserView"))
    .toMatchInlineSnapshot(`
      {
        "BrowserSessionView": 0,
        "BrowserView": 0,
        "SessionSwitcher": 0,
        "SideBar": 1,
      }
    `);
});
