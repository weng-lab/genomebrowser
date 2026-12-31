import { createServer, type Socket } from "node:net";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { expect, it, vi } from "vitest";
import { closeAccessRedis, withAgentRedis } from "../../platform/server/accessRedis";
import { createRedisConnection } from "../../platform/server/redis";

// Answer node-redis's handshake, then accept commands without necessarily replying.
// These test commands have single-line arguments, so we can read RESP arrays by line.
async function redisServer(handshakeDelayMs = 0) {
  const sockets = new Set<Socket>();
  const commands: string[] = [];
  let connections = 0;
  const server = createServer((socket) => {
    connections++;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    let remaining = 0;
    let command = "";
    createInterface({ input: socket }).on("line", (line) => {
      if (line.startsWith("*")) {
        remaining = Number(line.slice(1));
        command = "";
      } else if (!line.startsWith("$")) {
        command ||= line;
        if (--remaining > 0) return;
        if (command === "HELLO" || command === "CLIENT") {
          setTimeout(() => socket.write("+OK\r\n"), handshakeDelayMs);
        } else {
          commands.push(command.toUpperCase());
          const reply = command.toUpperCase() === "PUBLISH" ? ":1\r\n" : "+OK\r\n";
          if (line === "slow") setTimeout(() => socket.write(reply), 350);
          else if (line !== "stall") socket.write(reply);
        }
      }
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  return {
    url: `redis://127.0.0.1:${address.port}`,
    commands,
    connections: () => connections,
    close() {
      for (const socket of sockets) socket.destroy();
      server.close();
    },
  };
}

const timeoutMs = 500;

async function expectTimeout(command: Promise<unknown>) {
  await expect(Promise.race([command, delay(2_500, "still pending")])).rejects.toMatchObject({
    name: "TimeoutError",
  });
}

it("expires a written access command, replacing only the stalled connection", async () => {
  const server = await redisServer();
  vi.stubEnv("REDIS_URL", server.url);
  const get = (key: string, limit?: number) =>
    withAgentRedis((client) => client.get(key), { timeoutMs: limit });
  try {
    expect(await get("warm")).toBe("OK");
    expect(await get("quick", timeoutMs)).toBe("OK");
    const idle = await withAgentRedis(
      async (client) => {
        await delay(timeoutMs * 2);
        return client.get("idle");
      },
      { timeoutMs },
    );
    expect(idle).toBe("OK");
    expect(server.connections()).toBe(1);
    await expectTimeout(get("stall", timeoutMs));
    expect(server.commands).toEqual(["GET", "GET", "GET", "GET"]);
    expect(await get("fresh")).toBe("OK");
    expect(server.connections()).toBe(2);
  } finally {
    vi.unstubAllEnvs();
    await closeAccessRedis();
    server.close();
  }
});

it("gives a one-use access command its full reply budget after a slow handshake", async () => {
  const server = await redisServer(350);
  vi.stubEnv("REDIS_URL", server.url);
  try {
    const value = await withAgentRedis((client) => client.getDel("slow"), { timeoutMs });
    expect(value).toBe("OK");
    expect(server.commands).toEqual(["GETDEL"]);
  } finally {
    vi.unstubAllEnvs();
    await closeAccessRedis();
    server.close();
  }
});

it("lets another access command finish when a shorter deadline expires", async () => {
  const server = await redisServer();
  vi.stubEnv("REDIS_URL", server.url);
  try {
    await withAgentRedis((client) => client.get("warm"));
    const [short, other] = await Promise.allSettled([
      withAgentRedis((client) => client.get("slow"), { timeoutMs: 100 }),
      withAgentRedis((client) => client.getDel("slow")),
    ]);
    expect(short).toMatchObject({ status: "rejected", reason: { name: "TimeoutError" } });
    expect(other).toEqual({ status: "fulfilled", value: "OK" });
    expect(server.commands).toEqual(["GET", "GET", "GETDEL"]);
  } finally {
    vi.unstubAllEnvs();
    await closeAccessRedis();
    server.close();
  }
});

it("stops waiting for a written command when the caller cancels", async () => {
  const server = await redisServer();
  vi.stubEnv("REDIS_URL", server.url);
  const caller = new AbortController();
  try {
    const pending = withAgentRedis((client) => client.get("stall"), { signal: caller.signal });
    await vi.waitFor(() => expect(server.commands).toEqual(["GET"]));
    caller.abort();
    await expect(pending).rejects.toBe(caller.signal.reason);
  } finally {
    vi.unstubAllEnvs();
    await closeAccessRedis();
    server.close();
  }
});

it("keeps the publisher when a caller aborts just after receiving its reply", async () => {
  const server = await redisServer();
  const connection = createRedisConnection({ url: server.url, timeoutMs });
  try {
    const { publisher } = await connection.connect();
    const caller = new AbortController();
    const client = publisher.withCommandOptions({ abortSignal: caller.signal });
    const receivers = await client.publish("channel", "done");
    caller.abort();
    expect(receivers).toBe(1);
    expect(publisher.isOpen).toBe(true);
  } finally {
    await connection.close();
    server.close();
  }
});

it("lets a publisher wait longer than the connection timeout when its caller allows it", async () => {
  const server = await redisServer();
  const connection = createRedisConnection({ url: server.url, timeoutMs: 150 });
  try {
    const { publisher } = await connection.connect();
    const cancelled = AbortSignal.abort();
    await expect(
      publisher.withCommandOptions({ abortSignal: cancelled }).publish("channel", "skip"),
    ).rejects.toBe(cancelled.reason);
    const reply = publisher
      .withCommandOptions({ abortSignal: AbortSignal.timeout(1_500) })
      .publish("channel", "slow");
    await expect(reply).resolves.toBe(1);
    expect(server.commands).toEqual(["PUBLISH"]);
    expect(server.connections()).toBe(2);
  } finally {
    await connection.close();
    server.close();
  }
});

it.each(["PUBLISH", "SUBSCRIBE"])("expires a written %s and reconnects", async (command) => {
  const server = await redisServer();
  const connection = createRedisConnection({ url: server.url, timeoutMs });
  try {
    const { publisher, subscriber } = await connection.connect();
    const disconnected = vi.fn();
    connection.onDisconnect(disconnected);
    const pending =
      command === "PUBLISH"
        ? publisher
            .withCommandOptions({ abortSignal: AbortSignal.timeout(timeoutMs) })
            .publish("channel", "stall")
        : subscriber.subscribe("stall", () => {});
    await expectTimeout(pending);
    expect(server.commands).toEqual([command]);
    expect(disconnected).toHaveBeenCalledTimes(command === "SUBSCRIBE" ? 1 : 0);
    expect(publisher.isOpen).toBe(command !== "PUBLISH");
    expect(subscriber.isOpen).toBe(command !== "SUBSCRIBE");
    const fresh = await connection.connect();
    expect(fresh.publisher.isOpen).toBe(true);
    expect(fresh.subscriber.isOpen).toBe(true);
    expect(server.connections()).toBe(3);
  } finally {
    await connection.close();
    server.close();
  }
});
