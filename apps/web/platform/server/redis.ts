import "server-only";
import { createClient } from "redis";
import { redisDeadline } from "./redisDeadline";

function instantiateClient(url: string, timeoutMs: number) {
  return createClient({
    url,
    // Fail fast while disconnected rather than queuing unbounded commands.
    disableOfflineQueue: true,
    socket: { connectTimeout: timeoutMs },
  });
}

export type RedisClient = ReturnType<typeof instantiateClient>;

function boundedClients(
  publisher: RedisClient,
  subscriber: RedisClient,
  timeoutMs: number,
  reset: () => void,
) {
  const bound = <T>(command: Promise<T>, signal?: AbortSignal) =>
    redisDeadline(command, AbortSignal.timeout(timeoutMs), reset, signal);
  return {
    publisher: {
      get isOpen() {
        return publisher.isOpen;
      },
      withCommandOptions(options: { abortSignal: AbortSignal }) {
        const client = publisher.withCommandOptions(options);
        return {
          publish: (channel: string, message: string) =>
            bound(client.publish(channel, message), options.abortSignal),
          eval: (script: string, args: { keys: string[]; arguments: string[] }) =>
            bound(client.eval(script, args), options.abortSignal),
          zRem: (key: string, member: string) =>
            bound(client.zRem(key, member), options.abortSignal),
        };
      },
    },
    subscriber: {
      get isOpen() {
        return subscriber.isOpen;
      },
      subscribe: (channel: string, listener: (message: string) => void) =>
        bound(subscriber.subscribe(channel, listener)),
      unsubscribe: (channel: string, listener: (message: string) => void) =>
        bound(subscriber.unsubscribe(channel, listener)),
    },
    destroy: reset,
  };
}

export type RedisClients = ReturnType<typeof boundedClients>;

/**
 * Shared Redis publisher + subscriber connection pair so `SessionBus` and
 * `CommandRelay` share two TCP connections per serverless process instead of four.
 */
export type RedisConnection = {
  connect(): Promise<RedisClients>;
  /** Subscribe to subscriber disconnect/error events so active SSE streams can close and catch up. */
  onDisconnect(listener: () => void): () => void;
  close(): Promise<void>;
};

export function createRedisConnection({
  url,
  timeoutMs = 5_000,
}: {
  url: string;
  timeoutMs?: number;
}): RedisConnection {
  let connecting: Promise<RedisClients> | undefined;
  let closed = false;
  const disconnectListeners = new Set<() => void>();

  const notifyDisconnect = () => {
    for (const listener of Array.from(disconnectListeners)) {
      try {
        listener();
      } catch (error) {
        console.error("Redis disconnect listener failed", error);
      }
    }
  };

  function makeClient(role: "publisher" | "subscriber") {
    const client = instantiateClient(url, timeoutMs);
    client.on("error", (error: unknown) => {
      console.error(`Redis ${role} error`, error);
      if (role === "subscriber") notifyDisconnect();
    });
    if (role === "subscriber") {
      client.on("end", notifyDisconnect);
    }
    return client;
  }

  function connect(): Promise<RedisClients> {
    // Once closing starts, the clients are being destroyed, so none are handed out.
    if (closed) return Promise.reject(new Error("Redis connection is closed"));
    connecting ??= (async () => {
      const clients = {
        publisher: makeClient("publisher"),
        subscriber: makeClient("subscriber"),
      };
      const all = Object.values(clients);
      const destroy = () => {
        for (const client of all) if (client.isOpen) client.destroy();
      };
      try {
        await redisDeadline(
          Promise.all(all.map((client) => client.connect())),
          AbortSignal.timeout(timeoutMs),
          destroy,
        );
      } catch (error) {
        destroy();
        throw error;
      }
      const ready = connecting;
      return boundedClients(clients.publisher, clients.subscriber, timeoutMs, () => {
        if (connecting === ready) connecting = undefined;
        destroy();
      });
    })().catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });
    return connecting;
  }

  return {
    connect,
    onDisconnect(listener) {
      disconnectListeners.add(listener);
      return () => {
        disconnectListeners.delete(listener);
      };
    },
    async close() {
      closed = true;
      const clients = await connecting?.catch(() => undefined);
      connecting = undefined;
      clients?.destroy();
    },
  };
}
