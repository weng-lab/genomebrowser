// How many checks run at once, and how long one can hold its place, in milliseconds.
const checksAtOnce = 6;
const longestHold = 10_000;

/** Runs a check once it has a place, or rejects if `signal` aborts before it does. */
export type CheckQueue = <Result>(
  check: () => Promise<Result>,
  signal: AbortSignal,
) => Promise<Result>;

/**
 * Runs file checks a few at a time, in the order they're given, so a long table doesn't request
 * every file at once. A check gives up its place when it ends, when its signal aborts, or, still
 * running, after ten seconds, so hosts that never answer don't hold up the others.
 */
export function createCheckQueue(): CheckQueue {
  const waiting = new Set<() => void>();
  let running = 0;
  const startNext = () => {
    for (const start of waiting) {
      if (running >= checksAtOnce) return;
      waiting.delete(start);
      start();
    }
  };
  return (check, signal) =>
    new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      let release = () => {};
      const start = () => {
        running += 1;
        const timer = setTimeout(() => release(), longestHold);
        release = () => {
          release = () => {};
          clearTimeout(timer);
          running -= 1;
          startNext();
        };
        check()
          .then(resolve, reject)
          .finally(() => release());
      };
      signal.addEventListener(
        "abort",
        () => {
          if (waiting.delete(start)) reject(signal.reason);
          else release();
        },
        { once: true },
      );
      waiting.add(start);
      startNext();
    });
}
