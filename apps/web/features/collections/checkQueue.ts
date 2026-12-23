import type { Failure } from "../browser/urlTracks";

// How many checks run at once, and how long one can hold its place and can take, in milliseconds.
const checksAtOnce = 6;
const longestHold = 10_000;
const longestCheck = 30_000;

/**
 * Runs a check once it has a place, or rejects if `signal` aborts before it does. The check stops
 * when its own signal aborts, as `signal` does or it takes too long, which is a failure.
 */
export type CheckQueue = <Result>(
  check: (signal: AbortSignal) => Promise<Result>,
  signal: AbortSignal,
) => Promise<Result | Failure>;

const tookTooLong: Failure = {
  ok: false,
  code: "UNREACHABLE",
  error: `The files took longer than ${longestCheck / 1000} seconds to check, so their host may be slow or down.`,
};

/**
 * Runs file checks a few at a time, in the order they're given, so a long table doesn't request
 * every file at once. A check gives up its place when it ends, when its signal aborts, or, still
 * running, after ten seconds, so hosts that never answer don't hold up the others. It fails after
 * thirty.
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
      const stop = new AbortController();
      let release = () => {};
      const start = () => {
        running += 1;
        const hold = setTimeout(() => release(), longestHold);
        const limit = setTimeout(() => {
          resolve(tookTooLong);
          stop.abort();
        }, longestCheck);
        release = () => {
          release = () => {};
          clearTimeout(hold);
          running -= 1;
          startNext();
        };
        check(stop.signal)
          .then(resolve, reject)
          .finally(() => {
            clearTimeout(limit);
            release();
          });
      };
      signal.addEventListener(
        "abort",
        () => {
          stop.abort(signal.reason);
          if (waiting.delete(start)) reject(signal.reason);
          else release();
        },
        { once: true },
      );
      waiting.add(start);
      startNext();
    });
}
