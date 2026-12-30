// node-redis removes command abort listeners once it writes to the socket.
// Keep the deadline through the reply, without timing out an idle connection.
export function redisDeadline<T>(
  operation: Promise<T>,
  timeout: AbortSignal,
  reset: () => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const expire = () => {
      reject(timeout.reason);
      reset();
    };
    // Cancellation stops this caller waiting. Keep watching the outstanding
    // reply so a cancelled request cannot leave a stale socket in use.
    const cancel = () => reject(signal?.reason);
    timeout.addEventListener("abort", expire, { once: true });
    if (signal?.aborted) cancel();
    else signal?.addEventListener("abort", cancel, { once: true });
    void operation.then(resolve, reject).finally(() => {
      timeout.removeEventListener("abort", expire);
      signal?.removeEventListener("abort", cancel);
    });
  });
}
