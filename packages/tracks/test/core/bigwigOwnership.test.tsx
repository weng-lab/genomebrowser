// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createBrowserStore, createTrackStore, GenomeBrowser } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { columns } from "../../src/bigwig/viewport/columns";
import type { Reply, WindowRequest, Work } from "../../src/bigwig/viewport/protocol";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const a = "https://example.test/a.bw";
const b = "https://example.test/b.bw";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function mount() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const requests = new Map<number, WindowRequest>();
  const cancelled = new Set<number>();
  const terminate = vi.fn<() => void>();
  // Reply to visible reads only. Verify the actual cancellation messages
  // that reach the browser's Worker API while speculative reads are pending.
  class TestWorker {
    onmessage?: (event: MessageEvent<Reply>) => void;
    terminate = terminate;
    postMessage(message: Work) {
      if ("cancel" in message) {
        cancelled.add(message.cancel);
        return;
      }
      const { id, request } = message;
      requests.set(id, request);
      if (request.priority === "visible") {
        const data = columns(request.region, request.width);
        queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: { id, data } })));
      }
    }
  }
  vi.stubGlobal("Worker", TestWorker);
  const cancellations = (url: string, priority: WindowRequest["priority"]) =>
    [...requests]
      .filter(([, request]) => request.url === url && request.priority === priority)
      .map(([id]) => cancelled.has(id));
  const browser = createBrowserStore({
    assembly: { id: "test", chromosomes: { chr1: 5000000 } },
    region: { chromosome: "chr1", start: 129000, end: 131000 },
    trackWidth: 1000,
  });
  const row = (id: string, url: string) =>
    bigWigModule.create({ base: { id, title: id }, config: { url } });
  const tracks = createTrackStore({
    modules: [bigWigModule],
    tracks: [row("first", a), row("second", a), row("other", b)],
  });
  const root = createRoot(document.createElement("div"));
  onTestFinished(async () => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      <GenomeBrowser engine="v2" sizing="fixed" browserStore={browser} trackStore={tracks} />,
    ),
  );
  await act(async () => vi.dynamicImportSettled());
  expect(browser.getState().isLoading).toBe(false);
  const remove = (id: string) =>
    act(async () => {
      expect(tracks.getState().removeTrack(id).ok).toBe(true);
    });
  return { tracks, remove, row, cancellations, terminate };
}

it("cancels a file's overview and pending prefetch timer only after its last row leaves", async () => {
  const { remove, cancellations, terminate } = await mount();
  await remove("first");
  expect(cancellations(a, "overview")).toEqual([false]);
  await remove("second");
  expect(cancellations(a, "overview")).toEqual([true]);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(cancellations(a, "prefetch")).toEqual([]);
  expect(cancellations(b, "overview")).toEqual([false]);
  expect(cancellations(b, "prefetch")).toEqual([false, false]);
  expect(terminate).not.toHaveBeenCalled();
});

it("cancels in-flight predictions when the last consumer switches to a different file", async () => {
  const { tracks, remove, cancellations, terminate } = await mount();
  await act(() => vi.advanceTimersByTimeAsync(1000));
  await remove("second");
  expect(cancellations(a, "prefetch")).toEqual([false, false]);
  await act(async () => {
    expect(tracks.getState().updateTrack("first", { config: { url: b } }).ok).toBe(true);
  });
  expect(cancellations(a, "prefetch")).toEqual([true, true]);
  expect(cancellations(a, "overview")).toEqual([true]);
  expect(cancellations(b, "overview")).toEqual([false]);
  expect(terminate).not.toHaveBeenCalled();
});

it("can restart an overview in the same turn as the previous owner's removal", async () => {
  const { tracks, remove, row, cancellations, terminate } = await mount();
  await remove("first");
  await act(async () => {
    expect(tracks.getState().removeTrack("second").ok).toBe(true);
    expect(tracks.getState().addTrack(row("replacement", a)).ok).toBe(true);
  });
  expect(cancellations(a, "overview")).toEqual([true, false]);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(cancellations(a, "prefetch")).toEqual([false, false]);
  await remove("replacement");
  expect(cancellations(a, "overview")).toEqual([true, true]);
  expect(cancellations(a, "prefetch")).toEqual([true, true]);
  expect(cancellations(b, "prefetch")).toEqual([false, false]);
  expect(terminate).not.toHaveBeenCalled();
});

it("drops a transient file when the host restores the previous source before the next paint", async () => {
  const { tracks, cancellations } = await mount();
  const transient = "https://example.test/temporary.bw";
  await act(async () => {
    for (const url of [transient, a]) {
      expect(tracks.getState().updateTrack("first", { config: { url } }).ok).toBe(true);
    }
  });
  expect(cancellations(transient, "visible")).toEqual([true]);
  expect(cancellations(transient, "overview")).toEqual([true]);
  expect(cancellations(a, "overview")).toEqual([false]);
});
