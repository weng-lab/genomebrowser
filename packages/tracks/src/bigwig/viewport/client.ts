import type { Reply, SignalWindow, WindowRequest, Work } from "./protocol";

type Port = { send(message: Work): void; dispose(): void };
type Task = {
  request: WindowRequest;
  finish: (reply: Reply) => void;
  abort: () => void;
};

/** A lazily loaded, self-contained worker. Hosts do not need a public assets directory. */
export function createClient() {
  const tasks = new Map<number, Task>();
  let nextId = 0;
  let port: Port | undefined;
  let closed = false;
  let starting = false;

  function receive(reply: Reply) {
    tasks.get(reply.id)?.finish(reply);
  }

  function attach(next: Port) {
    if (closed) {
      next.dispose();
      return;
    }
    port = next;
    for (const [id, { request }] of tasks) port.send({ id, request });
  }

  function rejectAll(cause: unknown) {
    starting = false;
    for (const id of tasks.keys()) receive({ id, error: String(cause) });
  }

  async function fallback() {
    port?.dispose();
    port = undefined;
    // Browsers without Worker support and CSPs blocking blob workers still
    // run the same projection and cancellation logic.
    const { createScheduler } = await import("./scheduler");
    attach(createScheduler(receive));
  }

  async function start() {
    starting = true;
    if (typeof Worker === "undefined") return fallback();
    try {
      // The last interested row may have gone away *during* the import.
      // react-doctor-disable-next-line react-doctor/async-defer-await
      const { default: BigWigWorker } = await import("./bigWig.worker?worker&inline");
      if (closed || !tasks.size) {
        starting = false;
        return;
      }
      const worker = new BigWigWorker({ name: "genomebrowser-bigwig" });
      worker.onmessage = (event: MessageEvent<Reply>) => receive(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        fallback().catch(rejectAll);
      };
      attach({
        send: (message) => worker.postMessage(message),
        dispose: () => {
          worker.onmessage = null;
          worker.onerror = null;
          worker.terminate();
        },
      });
    } catch {
      await fallback();
    }
  }

  function read(request: WindowRequest, signal: AbortSignal) {
    return new Promise<SignalWindow | null>((resolve, reject) => {
      signal.throwIfAborted();
      if (closed) throw new DOMException("Viewport closed", "AbortError");
      const id = ++nextId;
      function remove() {
        tasks.delete(id);
        signal.removeEventListener("abort", abort);
      }
      function abort() {
        remove();
        port?.send({ cancel: id });
        reject(signal.reason ?? new DOMException("Viewport closed", "AbortError"));
      }
      tasks.set(id, {
        request,
        abort,
        finish(reply) {
          remove();
          if ("error" in reply) reject(new Error(reply.error));
          else resolve(reply.data);
        },
      });
      signal.addEventListener("abort", abort, { once: true });
      if (port) port.send({ id, request });
      else if (!starting) start().catch(rejectAll);
    });
  }
  return {
    read,
    dispose() {
      closed = true;
      for (const task of tasks.values()) task.abort();
      port?.dispose();
    },
  };
}
