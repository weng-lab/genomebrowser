import { createScheduler } from "./scheduler";
import type { Work } from "./protocol";

const scheduler = createScheduler((reply) => {
  const data = "data" in reply ? reply.data : null;
  // The cached tiles own different buffers. Transferring a projection cannot
  // detach the worker's copy of a tile or another reader's result.
  globalThis.postMessage(reply, { transfer: data ? [data.low.buffer, data.high.buffer] : [] });
});

globalThis.onmessage = (event: MessageEvent<Work>) => scheduler.send(event.data);
