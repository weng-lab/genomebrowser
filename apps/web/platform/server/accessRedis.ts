import { createClient, type SetOptions } from "redis";
import { redisDeadline } from "./redisDeadline";

// Imported by both Next.js and Eve's Nitro runtime, so this file cannot import `server-only`.

const timeoutMs = 5_000;

function createAccessClient(url: string) {
  return createClient({
    url,
    disableOfflineQueue: true,
    // Each operation bounds its own commands, so an idle connection may stay open.
    socket: { connectTimeout: timeoutMs, reconnectStrategy: false },
  });
}

type AccessClient = ReturnType<typeof createAccessClient>;

/** The process's connection for agent access metadata, reused by every operation. */
type AccessConnection = {
  url: string;
  client: AccessClient;
  ready: Promise<AccessClient>;
  users: number;
};
let shared: AccessConnection | undefined;

/**
 * The shared connection to `REDIS_URL`, connecting it on first use. It never
 * reconnects on its own: once it closes or fails, the next operation opens another.
 */
function accessClient(): AccessConnection {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is required for agent access");
  if (shared && (shared.url !== url || !shared.client.isOpen)) {
    if (shared.client.isOpen) shared.client.destroy();
    shared = undefined;
  }
  if (shared) return shared;
  const client = createAccessClient(url);
  // An idle connection does not keep the process running.
  client.unref();
  const drop = () => {
    if (shared?.client === client) shared = undefined;
  };
  client.on("error", (error: unknown) => {
    console.error("Agent access Redis error", error);
    drop();
  });
  client.on("end", drop);
  const ready = client.connect().then(
    () => client,
    (error: unknown) => {
      drop();
      if (client.isOpen) client.destroy();
      throw error;
    },
  );
  shared = { url, client, ready, users: 0 };
  return shared;
}

// Only a command awaiting a reply can make the socket stale. Local work such
// as waiting between tab-presence checks must not retire a healthy connection.
function accessCommands(active: AccessConnection, limit: number, signal?: AbortSignal) {
  const run = <T>(send: (client: AccessClient) => Promise<T>) => {
    const timeout = AbortSignal.timeout(limit);
    const abortSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
    return redisDeadline(
      () => send(active.client.withCommandOptions({ abortSignal })),
      timeout,
      () => retire(active),
      signal,
    );
  };
  return {
    get: (key: string) => run((client) => client.get(key)),
    getDel: (key: string) => run((client) => client.getDel(key)),
    set: (key: string, value: string, options: SetOptions) =>
      run((client) => client.set(key, value, options)),
    exists: (key: string) => run((client) => client.exists(key)),
  };
}

// New callers reconnect immediately. Give other callers on this socket their
// own deadlines before destroying it, especially for one-use GETDEL replies.
function retire(active: AccessConnection) {
  if (shared === active) shared = undefined;
  if (active.users === 0 && active.client.isOpen) active.client.destroy();
}

/** Connect and bound each access command separately. Never replay a one-use command. */
export async function withAgentRedis<T>(
  operation: (redis: ReturnType<typeof accessCommands>) => Promise<T>,
  { timeoutMs: limit = timeoutMs, signal }: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<T> {
  signal?.throwIfAborted();
  const active = accessClient();
  active.users++;
  try {
    await redisDeadline(
      () => active.ready,
      AbortSignal.timeout(limit),
      () => retire(active),
      signal,
    );
    return await operation(accessCommands(active, limit, signal));
  } finally {
    active.users--;
    if (shared !== active) retire(active);
  }
}

/** Close and reset the shared agent access Redis connection (for graceful shutdown and tests). */
export async function closeAccessRedis(): Promise<void> {
  const active = shared;
  shared = undefined;
  if (!active) return;
  await active.ready.catch(() => {});
  if (active.client.isOpen) active.client.destroy();
}
