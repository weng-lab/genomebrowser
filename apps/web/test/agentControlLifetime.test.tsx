// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { useAgentControl } from "../features/mcp/RemoteControlProvider";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer, type SessionServer } from "./sessionServer";

class Stream extends EventTarget {
  static opened: Stream[] = [];
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  closed = false;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = new URL(url, "http://localhost").pathname;
    if (this.url.endsWith("/commands")) Stream.opened.push(this);
  }
  close() {
    this.closed = true;
  }
}

let server: SessionServer;
let probe: Probe | undefined;
let sessionId: string;
let observed: ReturnType<typeof useAgentControl>;

function ControlObserver() {
  observed = useAgentControl();
  return null;
}

const defaults = () => snapshot(createStores("hg38")!);

beforeEach(() => {
  stubLayout();
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
  server = installSessionServer();
  sessionId = server.add("Alpha", defaults());
  route.reset(`/browser/${sessionId}`);
  const sessionFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/agent-thread")) {
      return Response.json({ conversationId: null });
    }
    return sessionFetch(input, init);
  });
});

afterEach(() => {
  probe?.unmount();
  probe = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mountWorkspace() {
  probe = await renderWithProbe(
    <WorkspaceApp>
      <ControlObserver />
    </WorkspaceApp>,
  );
  // Wait for the session to open and Conversation inside AgentChat to mount.
  await vi.waitFor(() => {
    expect(document.querySelector("h1")?.textContent).toBe("Alpha");
    expect(document.querySelector('textarea[aria-invalid="false"]')).not.toBeNull();
  });
}

it("releases panel control when AgentChat unmounts on route navigation, without disturbing external control", async () => {
  await mountWorkspace();

  // Panel agent takes control while AgentChat is mounted.
  act(() => observed.control.take("panel"));
  expect(observed.held).toBe(true);

  // Navigating away from /browser unmounts BrowserPage and AgentChat while RemoteControlProvider persists.
  act(() => route.push("/settings"));
  await vi.waitFor(() => expect(observed.held).toBe(false));
  expect(observed.stops).toBe(false);

  // If panel control is taken while AgentChat is unmounted and the run finishes before returning,
  // remounting AgentChat in an idle state reconciles and releases panel control immediately.
  act(() => observed.control.take("panel"));
  expect(observed.held).toBe(true);
  act(() => route.push(`/browser/${sessionId}`));
  await vi.waitFor(() => expect(observed.held).toBe(false));

  // Control held by an external MCP agent survives AgentChat unmounting and remounting.
  act(() => observed.control.take("external"));
  expect(observed.held).toBe(true);
  act(() => route.push("/settings"));
  await vi.waitFor(() => expect(route.pathname()).toBe("/settings"));
  expect(observed.held).toBe(true);
  act(() => route.push(`/browser/${sessionId}`));
  await vi.waitFor(() => expect(document.querySelector("h1")?.textContent).toBe("Alpha"));
  expect(observed.held).toBe(true);
});
