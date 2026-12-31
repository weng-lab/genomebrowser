// @vitest-environment jsdom

import { NotificationProvider } from "../shared/ui/notifications";
import { setTestPathname } from "../test/workspaceFixture";
import { renderWithProbe, type Probe } from "@weng-lab/render-probe";
import { useParams } from "next/navigation";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WorkspaceLayout from "../app/(workspace)/layout";
import { BrowserPage } from "../app/(workspace)/browser/BrowserPage";
import { BrowserSessionView } from "../app/(workspace)/browser/BrowserSessionView";
import { createRulerStores } from "../features/browser/assemblies";
import { useRemoteControl } from "../features/mcp/RemoteControlProvider";
import { snapshot } from "../features/sessions/storeSnapshot";
import { controlSessionRequests, type SessionRequests } from "../test/sessionRequests";

// Render measurements need the mounted subscribers and precise control of the save acknowledgement.
// A ruler-only session keeps track readers out of the measurement.
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: "user_alice" }),
  useClerk: () => ({}),
  UserAvatar: () => null,
}));

let server: SessionRequests;
let mounted: Probe | undefined;
const defaults = () => snapshot(createRulerStores("hg38")!);
const heading = () => document.querySelector("h1")?.textContent;
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const sessionNames = () =>
  [...document.querySelectorAll('nav a[href^="/browser/"]')].map((link) => link.textContent);
const link = (name: string) =>
  [...document.querySelectorAll<HTMLAnchorElement>('nav a[href^="/browser/"]')].find((a) =>
    a.textContent.startsWith(name),
  );
const openSessions = () => act(async () => button("Session menu")!.click());

function RemoteControlReader() {
  return <p>{useRemoteControl().preference.enabled ? "Enabled" : "Disabled"}</p>;
}

function BrowserRoute() {
  const { sessionId } = useParams<{ sessionId?: string }>();
  return (
    <BrowserPage>
      <BrowserSessionView key={sessionId} sessionId={sessionId} />
    </BrowserPage>
  );
}

async function mount(sessionId?: string) {
  setTestPathname(sessionId ? `/browser/${sessionId}` : "/browser");
  mounted = await renderWithProbe(
    <NotificationProvider>
      <WorkspaceLayout>
        <BrowserRoute />
        <RemoteControlReader />
      </WorkspaceLayout>
    </NotificationProvider>,
  );
  if (sessionId) await vi.waitFor(() => expect(heading()).toBe("Alpha"));
  return mounted;
}

let connected = false;
beforeEach(() => {
  connected = false;
  sessionStorage.clear();
  server = controlSessionRequests();
  const sessions = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    if (url === "/api/account/settings")
      return Promise.resolve(Response.json({ remoteControl: connected, agentRemovals: "ask" }));
    if (url.endsWith("/agent-thread"))
      return Promise.resolve(Response.json({ conversationId: null }));
    return sessions(url, init);
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Session title subscriptions: a region edit changes neither the open session's name nor
// the session list. Acknowledgements only change timestamps, which the closed menu does
// not read. BrowserSessionView and BrowserView show the same stores.
it("measures session readers for an edit and its save acknowledgement", async () => {
  const id = server.add("Alpha", defaults());
  const probe = await mount(id);
  const write = server.hold("PATCH");

  const edit = await probe.measure(async () => {
    const highlight = button("Highlight")!;
    highlight.click();
    await vi.waitFor(() => expect(server.requests.at(-1)?.method).toBe("PATCH"));
  });
  console.log(
    "edit",
    edit.pick(
      "SessionSwitcher",
      "SessionTitle",
      "BrowserSessionView",
      "BrowserView",
      "SessionAlert",
      "SaveStatus",
    ),
  );

  const acknowledgement = await probe.measure(async () => {
    write.release();
    await vi.waitFor(() => expect(document.body.textContent).toContain("All changes saved"));
  });
  console.log(
    "acknowledgement",
    acknowledgement.pick(
      "BrowserSessionView",
      "BrowserView",
      "SessionSwitcher",
      "SessionTitle",
      "SessionAlert",
      "SaveStatus",
    ),
  );
});

// The saved names arrive once; the open menu renders to show them.
it("measures the session menu when saved sessions arrive", async () => {
  server.add("Alpha", defaults());
  const list = server.hold("GET");
  const probe = await mount();
  await openSessions();
  const report = await probe.measure(async () => {
    list.release();
    await vi.waitFor(() => expect(sessionNames()).toEqual([expect.stringMatching(/^Alpha/)]));
  });
  console.log("report", report.pick("SessionMenu", "SessionRow"));
});

it("measures the session menu when another session is deleted", async () => {
  const a = server.add("Alpha", defaults());
  server.add("Beta", defaults());
  const probe = await mount(a);
  await openSessions();
  await act(async () => button("Actions for session Beta")!.click());
  const report = await probe.measure(async () => {
    const actions = document.querySelectorAll<HTMLElement>('[role="menuitem"]');
    [...actions].find((item) => item.textContent === "Delete")!.click();
    await vi.waitFor(() => expect(sessionNames()).toEqual([expect.stringMatching(/^Alpha/)]));
  });
  console.log(
    "report",
    report.pick("SessionMenu", "SessionTitle", "BrowserSessionView", "BrowserView"),
  );
});

// The new URL mounts its page, still showing the open session; opening then swaps the stores.
it("measures session readers when the open session changes", async () => {
  const a = server.add("Alpha", defaults());
  const b = server.add("Beta", defaults());
  const probe = await mount(a);
  await openSessions();
  const report = await probe.measure(async () => {
    link("Beta")!.click();
    await vi.waitFor(() => expect(heading()).toBe("Beta"));
  });
  expect(window.location.pathname).toBe(`/browser/${b}`);
  console.log(
    "report",
    report.pick(
      "SessionSwitcher",
      "SessionTitle",
      "BrowserSessionView",
      "BrowserView",
      "RemoteControlReader",
    ),
  );
});

it("measures the browser when the side bar switches the left panel", async () => {
  const a = server.add("Alpha", defaults());
  const probe = await mount(a);
  const report = await probe.measure(async () => {
    button("Sessions")!.click();
    await vi.waitFor(() =>
      expect(document.querySelector("#left-panel h2")?.textContent).toBe("Sessions"),
    );
  });
  console.log(
    "report",
    report.pick("SideBar", "SessionSwitcher", "BrowserSessionView", "BrowserView"),
  );
});

it("measures the agent panel while a session hands off its connection", async () => {
  connected = true;
  const connections: { onopen: () => void }[] = [];
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      onopen!: () => void;
      constructor(url: string) {
        super();
        if (url.includes("/commands?")) connections.push(this);
      }
      close() {}
    },
  );
  const id = server.add("Alpha", defaults());
  const b = server.add("Beta", defaults());
  const probe = await mount(id);
  await vi.waitFor(() => expect(connections).toHaveLength(1));
  act(() => connections[0].onopen());
  await openSessions();
  const report = await probe.measure(async () => {
    link("Beta")!.click();
    await vi.waitFor(() => expect(connections).toHaveLength(2));
    act(() => connections[1].onopen());
  });
  expect(window.location.pathname).toBe(`/browser/${b}`);
  console.log(
    "report",
    report.pick("RemoteControlProvider", "AgentPanel", "BrowserSessionView", "BrowserView"),
  );
});
