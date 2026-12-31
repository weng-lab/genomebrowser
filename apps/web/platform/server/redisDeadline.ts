// node-redis removes command abort listeners once it writes to the socket.
// Keep the deadline through the reply, without timing out an idle connection.
export function redisDeadline<T>(
  start: () => Promise<T>,
  timeout: AbortSignal,
  reset: () => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    timeout.throwIfAborted();
    signal?.throwIfAborted();
    const operation = start();
    const cleanup = () => {
      timeout.removeEventListener("abort", expire);
      signal?.removeEventListener("abort", cancel);
    };
    const expire = () => {
      cleanup();
      reject(timeout.reason);
      reset();
    };
    // Cancellation stops this caller waiting. Keep watching the outstanding
    // reply so a cancelled request cannot leave a stale socket in use.
    const cancel = () => reject(signal?.reason);
    timeout.addEventListener("abort", expire, { once: true });
    if (signal?.aborted) cancel();
    else signal?.addEventListener("abort", cancel, { once: true });
    // A caller may abort as soon as it receives the reply.
    void operation.finally(cleanup).then(resolve, reject);
  });
}
