import { afterEach, expect, it, vi } from "vitest";
import { connectRemoteControl } from "../../features/mcp/remoteControl";

// A command can arrive between leaving a session and React detaching the old stream.
// Control just the incoming events and outgoing replies to exercise that ordering.
async function openTab() {
  const stream = Promise.withResolvers<EventTarget>();
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        stream.resolve(this);
      }
      close() {}
    },
  );
  const replies: unknown[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    replies.push(JSON.parse(init.body));
    return new Response(null, { status: 204 });
  });
  const session = new AbortController();
  const jobs: AbortSignal[] = [];
  const detach = connectRemoteControl(
    "/commands",
    async (_, signal) => {
      jobs.push(signal);
      await new Promise((resolve) => {
        signal.addEventListener("abort", resolve, { once: true });
      });
      return { ok: false, code: "CANCELLED", error: "Cancelled" };
    },
    session.signal,
    () => {},
  );
  const source = await stream.promise;
  const send = (type: string, data: unknown) =>
    source.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
  return {
    session,
    jobs,
    replies,
    detach,
    command(expiresAt = Date.now() + 10_000) {
      const commandId = crypto.randomUUID();
      send("command", { commandId, name: "export_image", params: {}, expiresAt });
      return commandId;
    },
    cancel: (commandId: string) => send("cancel", { commandId }),
  };
}

afterEach(() => vi.unstubAllGlobals());

it("cancels only the requested export until the tab detaches", async () => {
  const tab = await openTab();
  try {
    const first = tab.command();
    tab.command();
    tab.cancel(first);
    expect(tab.jobs.map((job) => job.aborted)).toEqual([true, false]);
  } finally {
    tab.detach();
  }
  expect(tab.jobs[1].aborted).toBe(true);
});

it("never starts expired exports or runs a late command against a new session", async ({
  onTestFinished,
}) => {
  const tab = await openTab();
  onTestFinished(tab.detach);
  tab.command(Date.now() - 1);
  tab.session.abort();
  const commandId = tab.command();
  await vi.waitFor(() =>
    expect(tab.replies).toMatchObject([
      { commandId, result: { ok: false, code: "SESSION_CLOSED" } },
    ]),
  );
  expect(tab.jobs).toHaveLength(0);
});
