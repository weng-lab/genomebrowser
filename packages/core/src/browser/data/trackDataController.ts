import { createTrackViewports, type MountedViewport } from "./trackViewports";
import { isTrackVisible } from "../state/trackSets";
import {
  basePairDetailVisible,
  getBasePairDetailStatus,
  type BasePairDetailStatus,
} from "../viewport/basePairDetail";
import type { AssemblyDefinition } from "../../genome/assembly";
import type { GenomicRegion } from "../../genome/region";
import { createFetchSignature } from "../../modules/fetchOnChange";
import type { ModuleRegistry } from "../../modules/registry";
import type { AnyTrackInstance, TrackFetch } from "../../modules/types";
import type { BrowserStoreInstance } from "../state/browserStore";
import type { TrackStoreInstance } from "../state/trackStore";
import {
  getContentPlacement,
  getRenderWindow,
  PAN_OVERSCAN_MULTIPLIER,
} from "../viewport/renderWindow";
import { createTrackResourceStore, type TrackResourceStoreInstance } from "./trackResourceStore";

const WIDTH_DEBOUNCE_MS = 200;

type TrackResultBase = {
  basePairDetail: boolean;
  /** Exact viewport at fetch time. A retained renderer keeps its original inputs. */
  view: GenomicRegion;
  /** The genomic region the data covers. */
  region: GenomicRegion;
  /** Debounced track width when the request started. */
  trackWidth: number;
  /** Visible span (`end - start`) when the request started. */
  visibleSpan: number;
  assemblyKey: string;
  fetchKey: string;
  demandKey: string;
};

type ReadyTrack = TrackResultBase & {
  status: "ready";
  data: unknown;
  viewport?: MountedViewport;
  /** Native data can already be in pixels at the exact demand width. */
  projectionWidth?: number;
};

export type TrackResult = ReadyTrack | (TrackResultBase & { status: "error"; error: string });

/** A preview carries immutable old inputs and is never a hit target. */
type Preview = { status: "preview"; result: ReadyTrack; detail: BasePairDetailStatus };
export type TrackDataState = { status: "loading" } | Preview | TrackResult;

type PendingRequest = { fetchKey: string; demandKey: string; controller: AbortController };

type TrackEntry = { current?: TrackResult; pending?: PendingRequest; preview?: Preview };

type Demand = {
  basePairDetail: boolean;
  assembly: AssemblyDefinition;
  assemblyKey: string;
  view: GenomicRegion;
  region: GenomicRegion;
  width: number;
  trackWidth: number;
  key: string;
};

export type TrackDataController = {
  /** Mirrors the measured track width. Changes are debounced before they refetch. */
  setTrackWidth(width: number): void;
  getBasePairDetail(trackId?: string): boolean;
  getBasePairDetailStatus(trackId?: string): BasePairDetailStatus;
  subscribe(listener: () => void): () => void;
  /** Stable until that track's displayed state changes. */
  getTrack(trackId: string): TrackDataState;
  /** Starts following the stores and fetching. Returns a function that stops and releases everything. */
  connect(): () => void;
};

const loadingState: TrackDataState = { status: "loading" };

/**
 * Owns track data for one mounted browser. Each track fetches on its own and
 * shows its result as soon as it arrives. The controller reads the region,
 * assembly and tracks straight from the stores, so a committed region starts
 * its requests and sets the browser store's `isLoading` in the same update.
 */
export function createTrackDataController({
  browserStore,
  trackStore,
  trackWidth: initialTrackWidth,
  engine = "v1",
  widthDebounceMs = WIDTH_DEBOUNCE_MS,
  resourceStore = createTrackResourceStore(),
}: {
  browserStore: BrowserStoreInstance;
  trackStore: TrackStoreInstance;
  trackWidth: number;
  widthDebounceMs?: number;
  engine?: "v1" | "v2";
  resourceStore?: TrackResourceStoreInstance;
}): TrackDataController {
  const viewports = engine === "v2" ? createTrackViewports() : null;
  const entries = new Map<string, TrackEntry>();
  const states = new Map<string, TrackDataState>();
  const fetchKeys = new WeakMap<AnyTrackInstance, string>();
  const assemblyKeys = new WeakMap<AssemblyDefinition, string>();
  const listeners = new Set<() => void>();
  let connected = false;
  let trackWidth = initialTrackWidth;
  let debouncedTrackWidth = initialTrackWidth;
  let widthTimer: ReturnType<typeof setTimeout> | undefined;
  let retainedTracks: AnyTrackInstance[] | undefined;

  const detailEligible = () => {
    const { region, basePairDetail } = browserStore.getState();
    return region.end - region.start <= basePairDetail.maxVisibleBases;
  };
  const nextDetail = (wasVisible: boolean) => {
    const { region } = browserStore.getState();
    return basePairDetailVisible(
      detailEligible(),
      trackWidth,
      region.end - region.start,
      wasVisible,
    );
  };
  let detailVisible = nextDetail(false);
  const nextDetailStatus = () =>
    getBasePairDetailStatus(
      detailVisible,
      detailEligible(),
      trackWidth,
      browserStore.getState().basePairDetail.maxVisibleBases,
    );
  let detailStatus = nextDetailStatus();
  const updateDetail = () => {
    const next = nextDetail(detailVisible);
    detailVisible = next;
    const status = nextDetailStatus();
    if (
      status.reason === detailStatus.reason &&
      status.zoomTargetBases === detailStatus.zoomTargetBases &&
      status.maxReadableBases === detailStatus.maxReadableBases
    )
      return false;
    detailStatus = status;
    return true;
  };

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const fetchKeyFor = (registry: ModuleRegistry, track: AnyTrackInstance) => {
    let key = fetchKeys.get(track);
    if (key === undefined) {
      key = createTrackFetchKey(registry, track);
      fetchKeys.set(track, key);
    }
    return key;
  };

  const assemblyKeyFor = (assembly: AssemblyDefinition) => {
    let key = assemblyKeys.get(assembly);
    if (key === undefined) {
      key = JSON.stringify(assembly);
      assemblyKeys.set(assembly, key);
    }
    return key;
  };

  const getDemand = (): Demand => {
    const { region: view, assembly } = browserStore.getState();
    const target = getRenderWindow(view, assembly, debouncedTrackWidth, PAN_OVERSCAN_MULTIPLIER);
    const region = target?.targetRenderRegion ?? view;
    const width = target?.renderWidth ?? Math.max(0, debouncedTrackWidth);
    const assemblyKey = assemblyKeyFor(assembly);
    const basePairDetail = detailEligible();
    return {
      basePairDetail,
      assembly,
      assemblyKey,
      view,
      region,
      width,
      trackWidth: debouncedTrackWidth,
      key: JSON.stringify({
        assembly: assemblyKey,
        region,
        width,
        basePairDetail,
        view: viewports ? view : undefined,
      }),
    };
  };

  const displayState = (
    entry: TrackEntry | undefined,
    fetchKey: string,
    demand: Demand,
    detail: BasePairDetailStatus,
  ) => {
    const current = entry?.current;
    const view = demand.view;
    if (viewports && entry?.pending) {
      if (
        current?.status !== "ready" ||
        current.fetchKey !== fetchKey ||
        current.assemblyKey !== demand.assemblyKey ||
        current.region.chromosome !== view.chromosome ||
        (!current.viewport?.paintPreview &&
          (current.region.end <= view.start || current.region.start >= view.end))
      )
        return loadingState;
      return (entry.preview ??= { status: "preview", result: current, detail });
    }
    // In v1 only a pan can reuse the previous window.
    return current &&
      current.fetchKey === fetchKey &&
      current.assemblyKey === demand.assemblyKey &&
      current.region.chromosome === view.chromosome &&
      current.visibleSpan === view.end - view.start
      ? current
      : loadingState;
  };

  const startFetch = (
    registry: ModuleRegistry,
    track: AnyTrackInstance,
    fetchKey: string,
    demand: Demand,
  ) => {
    const trackId = track.base.id;
    const entry = entries.get(trackId) ?? {};
    entry.pending?.controller.abort();
    const request: PendingRequest = {
      fetchKey,
      demandKey: demand.key,
      controller: new AbortController(),
    };
    entries.set(trackId, { current: entry.current, preview: entry.preview, pending: request });
    const base = {
      basePairDetail: demand.basePairDetail,
      view: demand.view,
      region: demand.region,
      trackWidth: demand.trackWidth,
      visibleSpan: demand.view.end - demand.view.start,
      assemblyKey: demand.assemblyKey,
      fetchKey,
      demandKey: demand.key,
    };

    const run = async (): Promise<TrackResult> => {
      try {
        const module = registry.get(track.type);
        const viewport = viewports?.resolve(module);
        const fetchTrack = viewport?.fetch ?? (module.fetch as TrackFetch<unknown, unknown>);
        // Use the SVG renderer's exact width. Rounding in a different order
        // can change the column count or the bin under the pointer.
        const projectionWidth = viewports?.isNative(module)
          ? getContentPlacement(demand.region, demand.view, demand.trackWidth, 0).width
          : undefined;
        const data = await fetchTrack({
          track: {
            base: { id: trackId, display: track.base.display },
            type: track.type,
            config: track.config,
          },
          demand: {
            basePairDetail: demand.basePairDetail,
            assembly: demand.assembly,
            region: demand.region,
            visibleRegion: demand.view,
            width: projectionWidth ?? demand.width,
          },
          resources: resourceStore.resourcesFor({ type: track.type, id: trackId }),
          signal: request.controller.signal,
        });
        return { ...base, status: "ready", data, viewport, projectionWidth };
      } catch (error) {
        return {
          ...base,
          status: "error",
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }
    };

    run()
      .then((result) => {
        // A newer request, a removed track, or a disconnect replaced this one.
        if (!connected || entries.get(trackId)?.pending !== request) return;
        entries.set(trackId, { current: result });
        update();
      })
      .catch((error: unknown) => {
        console.error(error);
      });
  };

  /** Brings every track in line with the stores and notifies if anything visible changed. */
  const update = () => {
    if (!connected) return;
    const previousDetail = detailStatus;
    const detailChanged = updateDetail();
    const { tracks, registry, trackSets, hiddenTrackIds } = trackStore.getState();
    const demand = getDemand();
    const chromosomeLength = demand.assembly.chromosomes[demand.view.chromosome] ?? 0;

    if (tracks !== retainedTracks) {
      retainedTracks = tracks;
      const trackIds = new Set(tracks.map((track) => track.base.id));
      for (const [trackId, entry] of entries) {
        if (trackIds.has(trackId)) continue;
        entry.pending?.controller.abort();
        entries.delete(trackId);
      }
      // Removing a track releases its stored fetcher resources.
      resourceStore.retain(tracks.map((track) => ({ type: track.type, id: track.base.id })));
      viewports?.retain(new Set(tracks.map((track) => registry.get(track.type))));
    }

    for (const track of tracks) {
      const trackId = track.base.id;
      if (!isTrackVisible(trackId, trackSets, hiddenTrackIds)) {
        const entry = entries.get(trackId);
        if (entry?.pending) {
          entry.pending.controller.abort();
          entries.set(trackId, { current: entry.current });
        }
        continue;
      }
      const fetchKey = fetchKeyFor(registry, track);
      const entry = entries.get(trackId);
      const current = entry?.current;
      const pending = entry?.pending;
      const isCurrentRequest = (result: { fetchKey: string; demandKey: string } | undefined) =>
        result?.fetchKey === fetchKey && result.demandKey === demand.key;
      if (isCurrentRequest(pending)) continue;
      // A native projection can include viewport-specific extrema even when
      // the underlying tiles already cover the new viewport.
      const reproject = viewports?.isNative(registry.get(track.type));
      if (
        current &&
        (isCurrentRequest(current) ||
          (!reproject && coversView(current, fetchKey, demand, chromosomeLength)))
      ) {
        if (pending) {
          pending.controller.abort();
          entries.set(trackId, { current });
        }
        continue;
      }
      startFetch(registry, track, fetchKey, demand);
    }

    setIsLoading([...entries.values()].some((entry) => entry.pending));
    let changed = detailChanged;
    for (const trackId of states.keys()) {
      if (entries.has(trackId)) continue;
      states.delete(trackId);
      changed = true;
    }
    for (const track of tracks) {
      const trackId = track.base.id;
      const next = displayState(
        entries.get(trackId),
        fetchKeyFor(registry, track),
        demand,
        previousDetail,
      );
      if (states.get(trackId) === next) continue;
      states.set(trackId, next);
      changed = true;
    }
    if (changed) notify();
  };

  const setIsLoading = (isLoading: boolean) => {
    if (browserStore.getState().isLoading !== isLoading) browserStore.setState({ isLoading });
  };

  /** A pending width change joins the next region, assembly, or track change instead of refetching twice. */
  const flushWidth = () => {
    if (widthTimer === undefined) return;
    clearTimeout(widthTimer);
    widthTimer = undefined;
    debouncedTrackWidth = trackWidth;
  };

  // A renderer using the shared detail hook must keep its old representation
  // until its replacement data is ready. Browser-level consumers stay live.
  const detailFor = (trackId?: string) => {
    const state = trackId !== undefined ? states.get(trackId) : undefined;
    return state?.status === "preview" ? state.detail : detailStatus;
  };

  return {
    setTrackWidth(width) {
      if (width === trackWidth) return;
      trackWidth = width;
      if (updateDetail()) notify();
      clearTimeout(widthTimer);
      widthTimer = undefined;
      if (widthDebounceMs <= 0) {
        debouncedTrackWidth = width;
        update();
        return;
      }
      widthTimer = setTimeout(() => {
        widthTimer = undefined;
        debouncedTrackWidth = trackWidth;
        update();
      }, widthDebounceMs);
    },
    getBasePairDetail: (id) => detailFor(id).reason === "ready",
    getBasePairDetailStatus: detailFor,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getTrack: (trackId) => states.get(trackId) ?? loadingState,
    connect() {
      connected = true;
      const unsubscribeBrowser = browserStore.subscribe((state, previous) => {
        if (
          state.region === previous.region &&
          state.assembly === previous.assembly &&
          state.basePairDetail.maxVisibleBases === previous.basePairDetail.maxVisibleBases
        )
          return;
        flushWidth();
        update();
      });
      const unsubscribeTracks = trackStore.subscribe((state, previous) => {
        if (
          state.tracks === previous.tracks &&
          state.registry === previous.registry &&
          state.trackSets === previous.trackSets &&
          state.hiddenTrackIds === previous.hiddenTrackIds
        )
          return;
        flushWidth();
        update();
      });
      update();

      return () => {
        connected = false;
        unsubscribeBrowser();
        unsubscribeTracks();
        clearTimeout(widthTimer);
        widthTimer = undefined;
        debouncedTrackWidth = trackWidth;
        for (const entry of entries.values()) entry.pending?.controller.abort();
        entries.clear();
        states.clear();
        retainedTracks = undefined;
        setIsLoading(false);
        viewports?.retain(new Set());
        resourceStore.clear();
      };
    },
  };
}

/**
 * Whether a finished result still serves the current demand without a new
 * request: same fetch inputs, assembly and zoom, and at least half a visible span of
 * data left beyond each edge of the view, or data reaching the chromosome end
 * on that side.
 */
function coversView(
  current: TrackResult,
  fetchKey: string,
  demand: Demand,
  chromosomeLength: number,
) {
  const { view } = demand;
  const span = view.end - view.start;
  if (
    current.status !== "ready" ||
    current.fetchKey !== fetchKey ||
    current.assemblyKey !== demand.assemblyKey ||
    current.region.chromosome !== view.chromosome ||
    current.visibleSpan !== span ||
    current.trackWidth !== demand.trackWidth ||
    current.basePairDetail !== demand.basePairDetail
  ) {
    return false;
  }
  const margin = span / 2;
  const leftCovered = current.region.start <= 0 || current.region.start <= view.start - margin;
  const rightCovered =
    current.region.end >= chromosomeLength || current.region.end >= view.end + margin;
  return leftCovered && rightCovered;
}

export function createTrackFetchKey(registry: ModuleRegistry, track: AnyTrackInstance) {
  return JSON.stringify({
    type: track.type,
    display: track.base.display,
    signature: createFetchSignature(registry.get(track.type), track),
  });
}
