// @vitest-environment jsdom

// Import first: it mocks the Next.js router before the app's modules load.
import { route, stubLayout, WorkspaceApp } from "./workspaceApp";
import { renderWithProbe } from "@weng-lab/render-probe";
import type { Probe } from "@weng-lab/render-probe";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createStores } from "../features/browser/assemblies";
import { useAgentControl } from "../features/mcp/RemoteControlProvider";
import { snapshot } from "../features/sessions/storeSnapshot";
import { installSessionServer } from "./sessionServer";
import type { SessionServer } from "./sessionServer";

class Stream extends EventTarget {
  static opened: Stream[] = [];
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  closed = false;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = new URL(url, "http://localhost").pathname;
    if (this.url.endsWith("/commands")) {
      Stream.opened.push(this);
    }
  }
  close() {
    this.closed = true;
  }
}

type FakeEve = {
  emit: (facts: unknown[]) => void;
  close: () => void;
  cancelCalls: number;
};

let server: SessionServer;
let probe: Probe | undefined;
let sessionId: string;
let observed: ReturnType<typeof useAgentControl>;
let eve: FakeEve;

function ControlObserver() {
  observed = useAgentControl();
  return null;
}

const defaults = () => snapshot(createStores("hg38")!);
const encoder = new TextEncoder();

function installFakeEve(baseFetch: typeof globalThis.fetch): FakeEve {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const fake: FakeEve = {
    cancelCalls: 0,
    emit(facts) {
      const line = JSON.stringify({ at: new Date().toISOString(), facts }) + "\n";
      controller?.enqueue(encoder.encode(line));
    },
    close() {
      try {
        controller?.close();
      } catch {
        // Stream already closed.
      }
      controller = undefined;
    },
  };

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/agent-thread")) {
      return Response.json({ conversationId: null });
    }
    if (url.endsWith("/eve/v1/session") && init?.method === "POST") {
      return Response.json({ sessionId: "conv_1", deliveryId: "del_1" });
    }
    if (url.includes("/eve/v1/session/conv_1/stream")) {
      const stream = new ReadableStream<Uint8Array>({
        start(streamController) {
          controller = streamController;
          fake.emit([
            { type: "session.started", data: {} },
            { type: "delivery.admitted", data: { deliveryId: "del_1" } },
            {
              type: "turn.started",
              data: { turnId: "turn_1", cause: { deliveryId: "del_1" }, follows: null },
            },
            {
              type: "delivery.consumed",
              data: {
                deliveryId: "del_1",
                turnId: "turn_1",
                parts: [{ kind: "text", text: "work" }],
              },
            },
          ]);
        },
        cancel() {
          controller = undefined;
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "x-eve-session-id": "conv_1",
          "x-eve-stream-version": "27",
          "x-eve-stream-format": "ndjson",
          "x-eve-stream-tail-index": "1",
        },
      });
    }
    if (url.endsWith("/eve/v1/session/conv_1/cancel") && init?.method === "POST") {
      fake.cancelCalls += 1;
      fake.emit([
        { type: "turn.settled", data: { turnId: "turn_1", outcome: "cancelled" } },
        {
          type: "delivery.settled",
          data: { deliveryId: "del_1", outcome: "handled", turnId: "turn_1" },
        },
      ]);
      return Response.json({ deliveryId: "del_cancel" });
    }
    return baseFetch(input, init);
  });

  return fake;
}

beforeEach(() => {
  stubLayout();
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
  server = installSessionServer();
  sessionId = server.add("Alpha", defaults());
  route.reset(`/browser/${sessionId}`);
  eve = installFakeEve(globalThis.fetch);
});

afterEach(() => {
  eve.close();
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
  await vi.waitFor(() => {
    expect(document.querySelector("h1")?.textContent).toBe("Alpha");
    expect(
      document.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden])"),
    ).not.toBeNull();
  });
  // Mark the remote control stream open so AgentChat allows sending messages.
  act(() => {
    Stream.opened.at(-1)?.onopen?.();
  });
}

async function submitChatMessage(message: string) {
  const input = await vi.waitFor(() => {
    const element = document.querySelector<HTMLTextAreaElement>("textarea:not([aria-hidden])");
    if (!element || element.disabled) {
      throw new Error("Waiting for enabled chat input");
    }
    return element;
  });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      input,
      message,
    );
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    document
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await vi.waitFor(() => expect(document.body.textContent).toContain("Working…"));
}

it("keeps panel lock and Stop alive when AgentChat unmounts mid-run, then releases once the run settles", async () => {
  await mountWorkspace();
  await submitChatMessage("work");

  act(() => observed.control.take("panel"));
  expect(observed.held).toBe(true);
  expect(observed.stops).toBe(true);

  // Leaving /browser unmounts BrowserPage and AgentChat while the session and run stay active.
  act(() => route.push("/settings"));
  await vi.waitFor(() => expect(route.pathname()).toBe("/settings"));
  expect(observed.held).toBe(true);
  expect(observed.stops).toBe(true);

  // When the run finishes while AgentChat is unmounted, panel control lifts immediately.
  act(() => {
    eve.emit([
      { type: "turn.settled", data: { turnId: "turn_1", outcome: "completed" } },
      {
        type: "delivery.settled",
        data: { deliveryId: "del_1", outcome: "handled", turnId: "turn_1" },
      },
    ]);
  });
  await vi.waitFor(() => expect(observed.held).toBe(false));
  expect(observed.stops).toBe(false);
});

it("still cancels an active panel run through control.stop() after AgentChat unmounts", async () => {
  await mountWorkspace();
  await submitChatMessage("work");

  act(() => observed.control.take("panel"));
  act(() => route.push("/settings"));
  await vi.waitFor(() => expect(route.pathname()).toBe("/settings"));
  expect(observed.held).toBe(true);
  expect(observed.stops).toBe(true);

  act(() => observed.control.stop());
  await vi.waitFor(() => expect(eve.cancelCalls).toBe(1));
  expect(observed.held).toBe(false);
  expect(observed.stops).toBe(false);
});

it("reconciles stale panel control on idle unmount/remount without disturbing external control", async () => {
  await mountWorkspace();

  // Idle unmount clears any stale panel lock.
  act(() => observed.control.take("panel"));
  expect(observed.held).toBe(true);
  act(() => route.push("/settings"));
  await vi.waitFor(() => expect(observed.held).toBe(false));

  // Stale panel lock acquired while unmounted lifts when AgentChat remounts idle.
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
