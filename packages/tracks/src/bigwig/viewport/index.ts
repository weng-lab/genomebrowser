import type { GenomicRegion, TrackViewport } from "@weng-lab/genomebrowser";
import type { BigWigConfig } from "../schema";
import { ByteCache } from "./cache";
import { createClient } from "./client";
import { createWindowPainter } from "./preview";
import type { SignalWindow, Source, WindowRequest } from "./protocol";
import { TiledBigWig, TiledDenseBigWig } from "./render";

type Drawing = SignalWindow & { source: Source; view: GenomicRegion; seriesId: string };
const center = (r: GenomicRegion) => (r.start + r.end) / 2;
const size = (r: GenomicRegion) => r.end - r.start;
const series = (s: Source, r: GenomicRegion) =>
  JSON.stringify([s.url, s.assembly, s.limit, r.chromosome]);
const keyFor = (r: WindowRequest) =>
  JSON.stringify([
    series(r, r.region),
    r.priority,
    r.region.start,
    r.region.end,
    r.width,
    r.visibleRegion.start,
    r.visibleRegion.end,
  ]);

function around(center: number, length: number, limit: number, chromosome: string) {
  const width = Math.min(limit, Math.round(length));
  const start = Math.max(0, Math.min(Math.round(center - width / 2), limit - width));
  return { chromosome, start, end: start + width };
}

type Interest = {
  seriesId: string;
  view: GenomicRegion;
  time: number;
  direction: number;
  retryAt: number;
  timer?: ReturnType<typeof setTimeout>;
  idle?: AbortController;
  bands: Map<number, { key: string; region: GenomicRegion; controller: AbortController }>;
};

/** The UI owns a small set of transferred projections. Native tiles stay in the worker. */
export function createBigWigViewport(): TrackViewport<BigWigConfig, Drawing> {
  const client = createClient();
  const paintWindow = createWindowPainter();
  let revision = 0;
  // This callback belongs to the mounted camera, never to a particular DOM row.
  let requestPaint: (() => void) | undefined;
  const windows = new ByteCache<Drawing>(8 * 1024 * 1024, 256);
  // Every row in this browser shares the current assembly and chromosome.
  // A file has at most one active series, regardless of how many rows use it.
  const interests = new Map<string, Interest>();
  const surveys = new Map<string, AbortController>();

  function cancelSpeculation(url: string) {
    const interest = interests.get(url);
    if (!interest) return;
    interests.delete(url);
    clearTimeout(interest.timer);
    interest.idle?.abort();
    for (const { key, controller } of interest.bands.values()) {
      surveys.delete(key);
      controller.abort();
    }
  }

  function remember(key: string, source: Source, view: GenomicRegion, data: SignalWindow) {
    const drawing = { ...data, view, source, seriesId: series(source, view) };
    revision++;
    windows.put(key, drawing, data.low.byteLength + data.high.byteLength);
    return drawing;
  }

  function observe(source: Source, view: GenomicRegion, settled: boolean, seriesId: string) {
    if (
      typeof navigator === "undefined" ||
      (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    )
      return;
    const now = performance.now();
    const { url } = source;
    const previous = interests.get(url);
    if (previous && previous.seriesId !== seriesId) cancelSpeculation(url);
    const interest: Interest = interests.get(url) ?? {
      seriesId,
      view,
      time: 0,
      direction: 0,
      retryAt: 0,
      bands: new Map(),
    };
    if (!settled && now - interest.time < 80) return;
    if (!interests.has(url) && interests.size >= 64) {
      cancelSpeculation(interests.keys().next().value!);
    }
    interests.delete(url);
    interests.set(url, interest);
    clearTimeout(interest.timer);
    interest.idle?.abort();
    const dx = center(view) - center(interest.view);
    const speed = settled ? 0 : dx / Math.max(20, now - interest.time);
    if (dx) interest.direction = Math.sign(dx);
    interest.view = view;
    interest.time = now;
    if (now < interest.retryAt) return;
    // Aligned native summaries cover short and long excursions. At speed,
    // spend the next request on the destination instead of abandoned detail.
    const overviews: [radius: number, width: number][] = [];
    // A single 16 bp/column overview covers a close-up and its first zooms
    // out. Leave the other overview slot available to a different signal.
    if (size(view) <= 12500 && Math.abs(speed) < 260) overviews.push([131072, 16384]);
    else if (size(view) <= 500000 && Math.abs(speed) < 1800) overviews.push([1048576, 8192]);
    if (size(view) >= 75000 || Math.abs(speed) > 650)
      overviews.push([Math.max(6291456, 2 ** Math.ceil(Math.log2(size(view) * 4))), 12288]);
    for (const [radius, width] of overviews) {
      const ahead = Math.max(-0.55 * radius, Math.min(0.55 * radius, speed * 500));
      const align = radius / 2;
      const target = Math.round((center(view) + ahead) / align) * align;
      const region = around(target, 2 * radius, source.limit, view.chromosome);
      const req: WindowRequest = {
        ...source,
        region,
        visibleRegion: region,
        width,
        priority: "overview",
      };
      const key = keyFor(req);
      if (windows.get(key) || surveys.has(key)) continue;
      // A settled read may outlive several frames. Give it time to finish
      // unless the new band is disjoint from the first one.
      const prior = interest.bands.get(radius);
      if (prior) {
        if (prior.region.start < view.end && prior.region.end > view.start) continue;
        surveys.delete(prior.key);
        prior.controller.abort();
      }
      if (surveys.size >= 24) break;
      const controller = new AbortController();
      interest.bands.set(radius, { key, region, controller });
      surveys.set(key, controller);
      client
        .read(req, controller.signal)
        .then(
          (data) => {
            if (controller.signal.aborted) return;
            if (data) {
              remember(key, source, region, data);
              requestPaint?.();
            } else interest.retryAt = performance.now() + 10000;
          },
          () => {
            if (!controller.signal.aborted) interest.retryAt = performance.now() + 3500;
          },
        )
        .finally(() => {
          // A new owner may have requested this very same band before the
          // aborted promise settled.
          if (surveys.get(key) === controller) surveys.delete(key);
          if (interest.bands.get(radius)?.controller === controller) interest.bands.delete(radius);
        });
    }
    return interest;
  }

  function predict(request: WindowRequest, interest: Interest) {
    const { region, visibleRegion: view, limit } = request;
    const controller = new AbortController();
    interest.idle = controller;
    const width = Math.max(1, Math.floor((request.width * size(view)) / size(region)));
    const targets = [
      around(center(view), Math.max(1, size(view) / 2), limit, view.chromosome),
      around(center(view), 2 * size(view), limit, view.chromosome),
    ];
    if (interest.direction)
      targets.unshift(
        around(
          center(view) + interest.direction * size(view) * 1.5,
          size(view),
          limit,
          view.chromosome,
        ),
      );
    for (const target of targets) {
      void client
        .read(
          { ...request, priority: "prefetch", width, region: target, visibleRegion: target },
          controller.signal,
        )
        .catch(() => {});
    }
  }

  return {
    retainTracks(configs) {
      const unused = new Set(interests.keys());
      for (const config of configs.values()) unused.delete(config.url);
      for (const url of unused) cancelSpeculation(url);
    },
    async fetch({ track, demand, signal = new AbortController().signal }) {
      const { assembly, region, width, visibleRegion } = demand;
      const source = {
        url: track.config.url,
        assembly: assembly.id,
        limit: assembly.chromosomes[region.chromosome],
      };
      const request: WindowRequest = {
        ...source,
        region,
        visibleRegion,
        width,
        priority: "visible",
      };
      const key = keyFor(request);
      const cached = windows.get(key);
      const result = cached ? null : client.read(request, signal);
      const interest = observe(source, visibleRegion, true, series(source, visibleRegion));
      const data = await result;
      signal.throwIfAborted();
      if (interest && interest.view === visibleRegion && interests.get(source.url) === interest) {
        // Multiple tracks may share a file and finish in the same turn.
        clearTimeout(interest.timer);
        interest.timer = setTimeout(() => predict(request, interest), 600);
      }
      if (cached) return cached;
      if (!data) throw new Error("No BigWig projection returned");
      return remember(key, source, visibleRegion, data);
    },
    render: { full: TiledBigWig, dense: TiledDenseBigWig },
    paintPreview(group, props) {
      const { visibleRegion: view, region, data } = props;
      requestPaint = props.requestPaint;
      if (interests.get(data.source.url)?.seriesId === data.seriesId)
        observe(data.source, view, false, data.seriesId);
      if (view.start >= region.start && view.end <= region.end && size(data.view) <= size(view) * 7)
        return false;
      return paintWindow(group, props, data.source.limit, revision, (extent) => {
        const sources = [data];
        for (const value of windows.values()) {
          if (
            value !== data &&
            value.seriesId === data.seriesId &&
            value.region.start < extent.end &&
            value.region.end > extent.start
          )
            sources.push(value);
        }
        return sources;
      });
    },
    dispose() {
      for (const url of interests.keys()) cancelSpeculation(url);
      requestPaint = undefined;
      client.dispose();
    },
  };
}
