import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCheckQueue } from "../../features/collections/checkQueue";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Queues `count` checks that end only when told to, recording which have started. */
function queueChecks(count: number) {
  const queue = createCheckQueue();
  const started: number[] = [];
  const checks = Array.from({ length: count }, (_, index) => {
    const controller = new AbortController();
    const { promise, resolve } = Promise.withResolvers<number>();
    const check = vi.fn<(signal: AbortSignal) => Promise<number>>(() => {
      started.push(index);
      return promise;
    });
    const result = queue(check, controller.signal);
    // An aborted check's rejection is expected.
    result.catch(() => {});
    return {
      result,
      end: () => resolve(index),
      abort: () => controller.abort(),
      stopped: () => check.mock.lastCall![0].aborted,
    };
  });
  return { started, checks };
}

it("runs checks six at a time, in order, as each ends", async () => {
  const { started, checks } = queueChecks(8);
  expect(started).toEqual([0, 1, 2, 3, 4, 5]);
  checks[3].end();
  await expect(checks[3].result).resolves.toBe(3);
  await vi.advanceTimersByTimeAsync(0);
  expect(started).toEqual([0, 1, 2, 3, 4, 5, 6]);
});

it("never starts a waiting check that's aborted, and gives a running one's place away once", async () => {
  const { started, checks } = queueChecks(10);
  checks[6].abort();
  await expect(checks[6].result).rejects.toThrow("aborted");
  checks[0].abort();
  expect(started).toEqual([0, 1, 2, 3, 4, 5, 7]);
  // Ending after its abort doesn't free a second place.
  checks[0].end();
  await vi.advanceTimersByTimeAsync(0);
  expect(started).toEqual([0, 1, 2, 3, 4, 5, 7]);
});

it("doesn't let checks that never end hold up the others", async () => {
  const { started, checks } = queueChecks(8);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(started).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  // A slow check still gives its result.
  checks[0].end();
  await expect(checks[0].result).resolves.toBe(0);
});

it("fails and stops a check still running after thirty seconds, counted from its start", async () => {
  const { started, checks } = queueChecks(7);
  await vi.advanceTimersByTimeAsync(29_000);
  expect(started).toHaveLength(7);
  checks[1].end();
  await vi.advanceTimersByTimeAsync(1_000);
  await expect(checks[0].result).resolves.toMatchObject({ ok: false, code: "UNREACHABLE" });
  expect(checks[0].stopped()).toBe(true);
  await expect(checks[1].result).resolves.toBe(1);
  // The seventh waited ten seconds for its place, so it has as long left.
  expect(checks[6].stopped()).toBe(false);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(checks[6].stopped()).toBe(true);
});

it("stops a running check when its signal aborts", async () => {
  const { checks } = queueChecks(1);
  checks[0].abort();
  expect(checks[0].stopped()).toBe(true);
});
