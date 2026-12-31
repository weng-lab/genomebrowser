import { createClient } from "redis";
import { countingProxy } from "../redisProxy";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRedisConnection, type RedisConnection } from "../../platform/server/redis";
import {
  createCommandRelay,
  type CommandRelay,
  type CommandRelayOptions,
} from "../../features/mcp/server/relay";
import { attachTab, closedPort, stalledServer, testNamespace, testRedisUrl } from "../redis";

// Real Redis. Each test uses its own namespace; relays stand in for server instances.
const relays: CommandRelay[] = [];
const connections: RedisConnection[] = [];
function relay(options: Partial<Omit<CommandRelayOptions, "connection">> & { url?: string } = {}) {
  const { url = testRedisUrl!, commandTimeoutMs = 1_000, ...rest } = options;
  const connection = createRedisConnection({ url, timeoutMs: commandTimeoutMs });
  connections.push(connection);
  const created = createCommandRelay({
    connection,
    namespace: testNamespace(),
    commandTimeoutMs,
    ...rest,
  });
  relays.push(created);
  return created;
}

const session = () => crypto.randomUUID();
const setRegion = {
  name: "set_region",
  params: { region: { chromosome: "chr1", start: 0, end: 10 } },
};
const never = () => new AbortController().signal;

afterEach(async () => {
  await Promise.all(relays.splice(0).map((relay) => relay.close()));
  await Promise.all(connections.splice(0).map((connection) => connection.close()));
});

describe.skipIf(!testRedisUrl)("command relay", () => {
  it("delivers a command to the attached tab and returns its reply", async () => {
    const commands = relay();
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");

    const result = commands.dispatch(id, setRegion, never());
    const command = await tab.command();
    expect(command).toEqual({
      commandId: expect.any(String),
      ...setRegion,
      expiresAt: expect.any(Number),
    });
    expect(
      await commands.reply(id, { commandId: command.commandId, result: { ok: true, value: 1 } }),
    ).toBe(true);
    expect(await result).toEqual({ ok: true, value: 1 });
    // The reply completed the command; a repeated one soon finds nothing waiting.
    // The relay stops listening in the background, so the first may still reach it.
    await vi.waitFor(async () =>
      expect(
        await commands.reply(id, { commandId: command.commandId, result: { ok: true, value: 2 } }),
      ).toBe(false),
    );
  });

  it("delivers between server instances that share a namespace", async () => {
    const namespace = testNamespace();
    const tabServer = relay({ namespace });
    const agentServer = relay({ namespace });
    const id = session();
    const tab = await attachTab(tabServer, id);
    if (tab === "taken") throw new Error("Tab was refused");

    const result = agentServer.dispatch(id, setRegion, never());
    const { commandId } = await tab.command();
    await tabServer.reply(id, { commandId, result: { ok: false, code: "NOPE", error: "No" } });
    expect(await result).toEqual({ ok: false, code: "NOPE", error: "No" });
  });

  it("keeps deployments apart", async () => {
    const id = session();
    const tab = await attachTab(relay(), id);
    expect(tab).not.toBe("taken");
    expect(await relay().dispatch(id, setRegion, never())).toMatchObject({
      ok: false,
      code: "NOT_CONNECTED",
    });
  });

  it("refuses commands past the per-session limit on every instance, until one finishes", async () => {
    const options = {
      namespace: testNamespace(),
      commandTimeoutMs: 5_000,
      maxPendingPerSession: 2,
    };
    const commands = relay(options);
    const other = relay(options);
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const first = commands.dispatch(id, setRegion, never());
    const second = other.dispatch(id, setRegion, never());
    const firstId = (await tab.command()).commandId;
    const secondId = (await tab.command()).commandId;
    for (const instance of [commands, other])
      expect(await instance.dispatch(id, setRegion, never())).toMatchObject({
        ok: false,
        code: "BUSY",
      });
    // Other sessions have their own limit.
    expect(await commands.dispatch(session(), setRegion, never())).toMatchObject({
      code: "NOT_CONNECTED",
    });

    await commands.reply(id, { commandId: firstId, result: { ok: true, value: 1 } });
    await Promise.race([first, second]);
    // The finished command's place frees once its cleanup reaches Redis.
    let third: Promise<unknown> | undefined;
    await expect
      .poll(async () => {
        const result = other.dispatch(id, setRegion, never());
        const busy = await Promise.race([
          result.then((value) => value.ok === false && value.code === "BUSY"),
          new Promise<false>((resolve) => {
            setTimeout(() => resolve(false), 200);
          }),
        ]);
        if (!busy) third = result;
        return busy;
      })
      .toBe(false);
    const thirdId = (await tab.command()).commandId;
    for (const commandId of [secondId, thirdId])
      await commands.reply(id, { commandId, result: { ok: true, value: 2 } });
    expect(await Promise.all([first, second, third])).toEqual([
      { ok: true, value: expect.any(Number) },
      { ok: true, value: expect.any(Number) },
      { ok: true, value: expect.any(Number) },
    ]);
  });

  it("frees the place of a command whose instance stopped, at its deadline", async () => {
    const namespace = testNamespace();
    const commands = relay({ namespace, maxPendingPerSession: 1 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    // An instance that stopped mid-command leaves its entry behind, without cleanup.
    const redis = createClient({ url: testRedisUrl });
    await redis.connect();
    await redis.zAdd(`${namespace}:pending:${id}`, {
      score: Date.now() + 300,
      value: crypto.randomUUID(),
    });
    redis.destroy();
    expect(await commands.dispatch(id, setRegion, never())).toMatchObject({ code: "BUSY" });

    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });
    const result = commands.dispatch(id, setRegion, never());
    const { commandId } = await tab.command();
    await commands.reply(id, { commandId, result: { ok: true, value: 3 } });
    expect(await result).toEqual({ ok: true, value: 3 });
  });

  it("keeps the pending limit's key until the latest deadline, whatever order commands arrive in", async () => {
    const namespace = testNamespace();
    const commands = relay({ namespace });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const long = commands.dispatch(id, setRegion, never(), { timeoutMs: 10_000 });
    await tab.command();
    const short = commands.dispatch(id, setRegion, never());
    await tab.command();
    const redis = createClient({ url: testRedisUrl });
    await redis.connect();
    try {
      expect(await redis.pTTL(`${namespace}:pending:${id}`)).toBeGreaterThan(5_000);
    } finally {
      redis.destroy();
    }
    tab.close();
    await Promise.all([long, short]);
  });

  it("ends a tab stream that was still attaching when the relay closed", async () => {
    for (const delayMs of [0, 1, 2, 5, 10, 20]) {
      const commands = relay({ heartbeatIntervalMs: 30_000 });
      const attaching = attachTab(commands, session()).catch(() => "failed" as const);
      await new Promise((resolve) => {
        setTimeout(resolve, delayMs);
      });
      const closing = commands.close();
      const tab = await attaching;
      if (typeof tab !== "string") await tab.ended;
      await closing;
    }
  }, 10_000);

  it("fails at once when no tab is attached", async () => {
    const started = Date.now();
    expect(await relay().dispatch(session(), setRegion, never())).toMatchObject({
      ok: false,
      code: "NOT_CONNECTED",
    });
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("refuses another tab while one holds the session, and accepts it once that tab leaves", async () => {
    const commands = relay();
    const id = session();
    const first = await attachTab(commands, id);
    if (first === "taken") throw new Error("Tab was refused");
    expect(await attachTab(commands, id)).toBe("taken");

    first.close();
    await first.ended;
    await expect.poll(() => attachTab(commands, id)).not.toBe("taken");
  });

  it("lets a tab's reconnect replace its previous connection, whose cleanup cannot release it", async () => {
    const commands = relay();
    const id = session();
    const tabId = crypto.randomUUID();
    const old = await attachTab(commands, id, tabId);
    if (old === "taken") throw new Error("Tab was refused");
    const pending = commands.dispatch(id, setRegion, never());
    await old.command();

    const current = await attachTab(commands, id, tabId);
    if (current === "taken") throw new Error("Reconnect was refused");
    // The replaced stream ends, and the command sent to it fails rather than wait or run again.
    await old.ended;
    expect(await pending).toMatchObject({ ok: false, code: "NOT_CONNECTED" });

    // Its cleanup has run; the session still belongs to the new connection.
    const result = commands.dispatch(id, setRegion, never());
    const { commandId } = await current.command();
    await commands.reply(id, { commandId, result: { ok: true, value: "new" } });
    expect(await result).toEqual({ ok: true, value: "new" });
    expect(await attachTab(commands, id)).toBe("taken");
  });

  it("fails a pending command as soon as its tab disconnects", async () => {
    const commands = relay({ commandTimeoutMs: 5_000 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const started = Date.now();
    const result = commands.dispatch(id, setRegion, never());
    await tab.command();
    tab.close();
    expect(await result).toMatchObject({ ok: false, code: "NOT_CONNECTED" });
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("asks the tab to stop a command its caller cancels", async () => {
    const commands = relay({ commandTimeoutMs: 5_000 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const caller = new AbortController();
    const result = commands.dispatch(id, setRegion, caller.signal);
    const { commandId } = await tab.command();

    caller.abort();
    expect(await result).toMatchObject({ ok: false, code: "CANCELLED" });
    expect(await tab.next()).toEqual({ event: "cancel", commandId });
    // A late reply changes nothing.
    expect(await commands.reply(id, { commandId, result: { ok: true, value: 1 } })).toBe(false);
  });

  it("times out a command the tab does not answer, and asks the tab to stop it", async () => {
    const commands = relay({ commandTimeoutMs: 300 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const result = commands.dispatch(id, setRegion, never());
    const { commandId, expiresAt } = await tab.command();
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 300);
    expect(await result).toMatchObject({ ok: false, code: "TIMEOUT" });
    expect(await tab.next()).toEqual({ event: "cancel", commandId });
  });

  it("gives a command its own time limit in place of the relay's", async () => {
    const commands = relay({ commandTimeoutMs: 300 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const started = Date.now();
    const result = commands.dispatch(id, setRegion, never(), { timeoutMs: 2_000 });
    const { commandId, expiresAt } = await tab.command();
    expect(expiresAt).toBeGreaterThan(started + 300);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 2_000);
    // The tab replies after the relay's own timeout has passed.
    await new Promise((resolve) => {
      setTimeout(resolve, 600);
    });
    expect(await commands.reply(id, { commandId, result: { ok: true, value: 1 } })).toBe(true);
    expect(await result).toEqual({ ok: true, value: 1 });
  });

  it("fails an in-flight dispatch when its own reply subscriber is discarded", async () => {
    const namespace = testNamespace();
    const agent = relay({ namespace });
    const browser = relay({ namespace });
    const id = session();
    const tab = await attachTab(browser, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const result = agent.dispatch(id, setRegion, never());
    await tab.command();
    const clients = await connections[0].connect();
    clients.destroy();
    expect(await result).toMatchObject({ ok: false, code: "RELAY_UNAVAILABLE" });
  });

  it("keeps the tab and its pending command through a transient Redis reconnect", async () => {
    const proxy = await countingProxy(testRedisUrl!);
    const namespace = testNamespace();
    const commands = relay({ namespace, url: proxy.url, commandTimeoutMs: 5_000 });
    const other = relay({ namespace });
    try {
      const id = session();
      const tab = await attachTab(commands, id);
      if (tab === "taken") throw new Error("Tab was refused");
      const result = commands.dispatch(id, setRegion, never());
      const { commandId } = await tab.command();
      proxy.cut();
      await vi.waitFor(() => expect(proxy.connections()).toBe(4));
      const reply = { commandId, result: { ok: true, value: "saved" } } as const;
      await vi.waitFor(async () => expect(await other.reply(id, reply)).toBe(true));
      expect(await result).toEqual(reply.result);
      const next = other.dispatch(id, setRegion, never());
      const nextCommand = await Promise.race([tab.command(), tab.ended]);
      if (!nextCommand) throw new Error("A transient socket error closed the tab stream");
      await other.reply(id, { ...reply, commandId: nextCommand.commandId });
      expect(await next).toEqual(reply.result);
    } finally {
      await commands.close();
      await connections[0].close();
      await proxy.close();
    }
  });

  it("lets a tab reattach when the shared subscriber is discarded", async () => {
    const commands = relay();
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    const clients = await connections[0].connect();
    clients.destroy();
    await tab.ended;
    await expect.poll(() => attachTab(commands, id)).not.toBe("taken");
  });

  it("ends a tab stream when its lifetime ends, freeing the session for its reconnect", async () => {
    const commands = relay({ streamLifetimeMs: 200 });
    const id = session();
    const tab = await attachTab(commands, id);
    if (tab === "taken") throw new Error("Tab was refused");
    await tab.ended;
    await expect.poll(() => attachTab(commands, id)).not.toBe("taken");
  });

  it("hands out no Redis clients once the connection starts closing", async () => {
    const connection = createRedisConnection({ url: testRedisUrl! });
    connections.push(connection);
    const clients = await connection.connect();
    const closing = connection.close();
    await expect(connection.connect()).rejects.toThrow("Redis connection is closed");
    await closing;
    expect(clients.publisher.isOpen).toBe(false);
    expect(clients.subscriber.isOpen).toBe(false);
  });

  it("fails within the command timeout when Redis is unreachable", async () => {
    const commands = relay({ url: await closedPort(), commandTimeoutMs: 300 });
    const started = Date.now();
    expect(await commands.dispatch(session(), setRegion, never())).toMatchObject({
      ok: false,
      code: "RELAY_UNAVAILABLE",
    });
    await expect(commands.attach(session(), crypto.randomUUID(), never())).rejects.toThrow(
      "Could not attach the browser tab",
    );
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("fails within the command timeout when Redis stalls, and cancels without waiting for it", async () => {
    const stalled = await stalledServer();
    try {
      const commands = relay({ url: stalled.url, commandTimeoutMs: 300 });
      let started = Date.now();
      expect(await commands.dispatch(session(), setRegion, never())).toMatchObject({
        ok: false,
        code: "RELAY_UNAVAILABLE",
      });
      expect(Date.now() - started).toBeLessThan(1_000);

      const caller = new AbortController();
      started = Date.now();
      const result = commands.dispatch(session(), setRegion, caller.signal);
      caller.abort();
      expect(await result).toMatchObject({ ok: false, code: "CANCELLED" });
      expect(Date.now() - started).toBeLessThan(100);

      started = Date.now();
      await expect(commands.attach(session(), crypto.randomUUID(), never())).rejects.toThrow(
        "Could not attach the browser tab",
      );
      expect(Date.now() - started).toBeLessThan(1_000);
    } finally {
      await stalled.close();
    }
  });
});
