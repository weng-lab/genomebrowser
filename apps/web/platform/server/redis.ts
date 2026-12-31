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
type Role = "publisher" | "subscriber";
type DisconnectListener = (reason: "error" | "end") => void;

function destroy(client: RedisClient) {
  if (client.isOpen) client.destroy();
}

function boundedClients(publisher: RedisClient, subscriber: RedisClient, timeoutMs: number) {
  const resetPublisher = () => destroy(publisher);
  const resetSubscriber = () => destroy(subscriber);
  return {
    publisher: {
      get isOpen() {
        return publisher.isOpen;
      },
      get isReady() {
        return publisher.isReady;
      },
      once: publisher.once.bind(publisher),
      off: publisher.off.bind(publisher),
      withCommandOptions(options: { abortSignal: AbortSignal }) {
        const client = publisher.withCommandOptions(options);
        // Dispatch, lease renewal and revision hints each supply their own deadline.
        const bound = <T>(send: () => Promise<T>) =>
          redisDeadline(send, options.abortSignal, resetPublisher);
        return {
          publish: (channel: string, message: string) =>
            bound(() => client.publish(channel, message)),
          eval: (script: string, args: { keys: string[]; arguments: string[] }) =>
            bound(() => client.eval(script, args)),
          zRem: (key: string, member: string) => bound(() => client.zRem(key, member)),
        };
      },
    },
    subscriber: {
      get isOpen() {
        return subscriber.isOpen;
      },
      subscribe: (
        channel: string,
        listener: (message: string) => void,
        deadline = AbortSignal.timeout(timeoutMs),
      ) => redisDeadline(() => subscriber.subscribe(channel, listener), deadline, resetSubscriber),
      unsubscribe: (
        channel: string,
        listener: (message: string) => void,
        deadline = AbortSignal.timeout(timeoutMs),
      ) =>
        redisDeadline(() => subscriber.unsubscribe(channel, listener), deadline, resetSubscriber),
    },
    destroy() {
      resetPublisher();
      resetSubscriber();
    },
  };
}

export type RedisClients = ReturnType<typeof boundedClients>;

/**
 * Shared Redis publisher + subscriber connection pair so `SessionBus` and
 * `CommandRelay` share two TCP connections per serverless process instead of four.
 */
export type RedisConnection = {
  connect(): Promise<RedisClients>;
  /** Session streams catch up after any gap. Only an ended subscriber loses its subscriptions. */
  onDisconnect(listener: DisconnectListener): () => void;
  close(): Promise<void>;
};

export function createRedisConnection({
  url,
  timeoutMs = 5_000,
}: {
  url: string;
  timeoutMs?: number;
}): RedisConnection {
  const connecting = new Map<Role, Promise<RedisClient>>();
  let closed = false;
  const disconnectListeners = new Set<DisconnectListener>();

  const notifyDisconnect = (reason: "error" | "end") => {
    for (const listener of Array.from(disconnectListeners)) {
      try {
        listener(reason);
      } catch (error) {
        console.error("Redis disconnect listener failed", error);
      }
    }
  };

  // A stalled publisher must not tear down a healthy subscriber, or vice versa.
  function connectClient(role: Role) {
    const cached = connecting.get(role);
    if (cached) return cached;
    const client = instantiateClient(url, timeoutMs);
    const drop = () => {
      if (connecting.get(role) === ready) connecting.delete(role);
    };
    client.on("error", (error: unknown) => {
      console.error(`Redis ${role} error`, error);
      if (role === "subscriber") notifyDisconnect("error");
    });
    client.on("end", () => {
      drop();
      if (role === "subscriber") notifyDisconnect("end");
    });
    const ready = redisDeadline(
      () => client.connect(),
      AbortSignal.timeout(timeoutMs),
      () => destroy(client),
    ).then(
      () => client,
      (error: unknown) => {
        drop();
        destroy(client);
        throw error;
      },
    );
    connecting.set(role, ready);
    return ready;
  }

  return {
    async connect() {
      if (closed) throw new Error("Redis connection is closed");
      const [publisher, subscriber] = await Promise.all([
        connectClient("publisher"),
        connectClient("subscriber"),
      ]);
      return boundedClients(publisher, subscriber, timeoutMs);
    },
    onDisconnect(listener) {
      disconnectListeners.add(listener);
      return () => {
        disconnectListeners.delete(listener);
      };
    },
    async close() {
      closed = true;
      const clients = await Promise.allSettled(connecting.values());
      for (const result of clients) if (result.status === "fulfilled") destroy(result.value);
    },
  };
}
