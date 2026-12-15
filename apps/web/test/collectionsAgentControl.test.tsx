// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";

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

const heading = () => document.querySelector("h1")?.textContent;
/** The parts the control lock holds: inert and busy, unlike the hidden right panel, which is only inert. */
const lockedParts = () => document.querySelectorAll('[inert][aria-busy="true"]').length;
function click(selector: string) {
  return act(async () => document.querySelector<HTMLElement>(selector)!.click());
}
function control(name: string, commandId: string) {
  return act(async () =>
    Stream.opened.at(-1)!.send({ commandId, name, expiresAt: Date.now() + 5000, params: {} }),
  );
}

beforeEach(async () => {
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
  server = installSessionServer();
  stubLayout();
  const alpha = server.add("Alpha", snapshot(createStores("hg38")!));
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
  await click('nav[aria-label="Workspace"] button[aria-label="Tracks"]');
  await vi.waitFor(() =>
    expect(document.querySelector('#left-panel [inert][aria-busy="true"]')?.textContent).toContain(
      "Save session tracks",
    ),
  );

  // The Collections page still lists tracks, but adds and removes none.
  await click('nav a[aria-label="Collections"]');
  const gencode40 = "GENCODE 40 comprehensive";
  const item = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((each) =>
      each.querySelector(".MuiTreeItem-label")?.textContent.startsWith("Gene annotations"),
    );
    expect(found).toBeDefined();
    return found!;
  });
  await act(async () => item.querySelector<HTMLElement>(".MuiTreeItem-content")!.click());
  const toggle = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="row"]')]
      .find((row) => row.textContent.includes(gencode40))
      ?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  await vi.waitFor(() => expect(toggle("Agent has control")?.disabled).toBe(true));

  await control("release_control", "0b6f0bd5-9a77-4a43-9d21-0c7a3c3d0e22");
  await vi.waitFor(() => expect(toggle(`Add ${gencode40} to the session`)?.disabled).toBe(false));
});
