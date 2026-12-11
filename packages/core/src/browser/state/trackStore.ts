import { create } from "zustand";
import type { StoreApi, UseBoundStore } from "zustand";
import type { MutationFailure } from "../../mutation";
import { PublicInputValidationError } from "../../modules/schemas";
import { createModuleRegistry } from "../../modules/registry";
import type { ModuleRegistry } from "../../modules/registry";
import type {
  AnyTrackInstance,
  AnyTrackModule,
  TrackMutationResult,
  TrackMutationErrorCode,
  TrackUpdate,
} from "../../modules/types";
import { getTrackPlacement, getAdjacentTrackSetPlacement } from "./trackPlacement";
import type { TrackMoveSource, TrackMoveDestination } from "./trackPlacement";
import {
  getTrackSet,
  findTrackSet,
  getTrackBlocks,
  parseTrackSet,
  validateTrackSets,
  retainTrackMembership,
  ungroupReducedTrackSets,
  orderTrackSets,
  isContiguousOrder,
} from "./trackSets";
import type { TrackSet, TrackSetInput } from "./trackSets";
import { sortTrackItems } from "./trackSort";
import type { TrackSortRule } from "./trackSort";
import { existing } from "../../invariants";

export type TrackStoreOptions<
  Modules extends readonly AnyTrackModule[] = readonly AnyTrackModule[],
  Track extends AnyTrackInstance = AnyTrackInstance,
> = {
  modules: Modules;
  tracks?: Track[];
  trackSets?: readonly TrackSetInput[];
  hiddenTrackIds?: readonly string[];
  /** Track IDs pinned at the top, in order. Missing IDs are reserved for later additions. */
  pinnedTrackIds?: readonly string[];
};

export type TrackStore<Modules extends readonly AnyTrackModule[] = readonly AnyTrackModule[]> = {
  tracks: AnyTrackInstance[];
  trackSets: readonly TrackSet[];
  hiddenTrackIds: readonly string[];
  createTrackSet: (input: TrackSetInput) => TrackMutationResult;
  updateTrackSet: (
    id: string,
    update: Partial<Pick<TrackSet, "title" | "visible" | "allowTrackTransfer">>,
  ) => TrackMutationResult;
  updateTrackSetDisplay: (id: string, display: string) => TrackMutationResult;
  ungroupTrackSet: (id: string) => TrackMutationResult;
  moveTrackItem: (
    source: TrackMoveSource,
    destination: TrackMoveDestination,
  ) => TrackMutationResult;
  sortTrackSet: (id: string, rules: readonly TrackSortRule[]) => TrackMutationResult;
  moveTrackSet: (id: string, direction: "up" | "down") => TrackMutationResult;
  setTrackVisibility: (id: string, visible: boolean) => TrackMutationResult;
  order: string[];
  pinnedTrackIds: readonly string[];
  setPinnedTrackIds: (ids: readonly string[]) => TrackMutationResult;
  registry: ModuleRegistry<Modules>;
  setTracks: <Track extends AnyTrackInstance>(tracks: Track[]) => TrackMutationResult;
  addTrack: <Track extends AnyTrackInstance>(track: Track, index?: number) => TrackMutationResult;
  removeTrack: (id: string) => TrackMutationResult;
  applyTrackChanges: <Track extends AnyTrackInstance>(changes: {
    add?: Track[];
    remove?: string[];
  }) => TrackMutationResult;
  reorderTracks: (ids: string[]) => TrackMutationResult;
  updateTrack: <Config, InteractionItem = unknown>(
    id: string,
    update: TrackUpdate<Config, InteractionItem>,
  ) => TrackMutationResult;
  getTrack: (id: string) => AnyTrackInstance | undefined;
};

export type TrackStoreInstance<
  Modules extends readonly AnyTrackModule[] = readonly AnyTrackModule[],
> = UseBoundStore<StoreApi<TrackStore<Modules>>>;

export function createTrackStore<
  const Modules extends readonly AnyTrackModule[],
  Track extends AnyTrackInstance = AnyTrackInstance,
>(options: TrackStoreOptions<Modules, Track>): TrackStoreInstance<Modules> {
  const registry = createModuleRegistry(options.modules);
  const initialTracks = validateTracks(options.tracks ?? [], registry);
  assertUniqueTrackIds(initialTracks);

  const trackSets = (options.trackSets ?? []).map((input) => {
    const parsed = parseTrackSet(input);
    if (!parsed.success) {
      throw new Error(parsed.error.message);
    }
    return parsed.data;
  });
  const membership = validateTrackSets(trackSets, initialTracks);
  if (!membership.ok) {
    throw new Error(membership.error);
  }
  const initialIds = new Set(initialTracks.map((track) => track.base.id));
  const hiddenTrackIds = [...new Set(options.hiddenTrackIds)].filter((id) => initialIds.has(id));
  const pinnedTrackIds = [...new Set(options.pinnedTrackIds)];

  return create<TrackStore<Modules>>((setState, get) => {
    function commitMembership(tracks: AnyTrackInstance[]): TrackMutationResult {
      const result = getUniqueTrackIdsResult(tracks);
      if (!result.ok) {
        return result;
      }
      const state = get();
      const membership = retainTrackMembership(tracks, state);
      const valid = validateTrackSets(membership.trackSets, tracks);
      if (!valid.ok) {
        return valid;
      }
      setState({
        ...getOrderedTracks(tracks, membership.pinnedTrackIds, membership.trackSets),
        ...membership,
      });
      return mutationOk;
    }

    return {
      ...getOrderedTracks(initialTracks, pinnedTrackIds, trackSets),
      trackSets,
      hiddenTrackIds,
      pinnedTrackIds,
      setPinnedTrackIds: (ids) => {
        const pinnedTrackIds = [...new Set(ids)];
        setState({
          ...getOrderedTracks(get().tracks, pinnedTrackIds, get().trackSets),
          pinnedTrackIds,
        });
        return mutationOk;
      },
      registry,
      createTrackSet: (input) => {
        const parsed = parseTrackSet(input);
        if (!parsed.success) {
          return mutationError("INVALID_TRACK_SET", parsed.error.message);
        }
        const state = get();
        const trackSets = [...state.trackSets, parsed.data];
        const valid = validateTrackSets(trackSets, state.tracks);
        if (!valid.ok) {
          return valid;
        }
        setState({ ...getOrderedTracks(state.tracks, state.pinnedTrackIds, trackSets), trackSets });
        return mutationOk;
      },
      updateTrackSet: (id, update) => {
        const state = get();
        const current = getTrackSet(id, state.trackSets);
        if (!current) {
          return mutationError("TRACK_SET_NOT_FOUND", `No track set found for id: ${id}`);
        }
        const parsed = parseTrackSet({
          ...current,
          ...update,
          id: current.id,
          trackIds: current.trackIds,
        });
        if (!parsed.success) {
          return mutationError("INVALID_TRACK_SET", parsed.error.message);
        }
        setState({
          trackSets: state.trackSets.map((trackSet) =>
            trackSet.id === id ? parsed.data : trackSet,
          ),
        });
        return mutationOk;
      },
      ungroupTrackSet: (id) => {
        const state = get();
        const trackSet = getTrackSet(id, state.trackSets);
        if (!trackSet) {
          return mutationError("TRACK_SET_NOT_FOUND", `No track set found for id: ${id}`);
        }
        const members = new Set(trackSet.trackIds);
        const hiddenTrackIds = state.hiddenTrackIds.filter((trackId) => !members.has(trackId));
        const trackSets = state.trackSets.filter((item) => item !== trackSet);
        setState({
          ...getOrderedTracks(state.tracks, state.pinnedTrackIds, trackSets),
          trackSets,
          hiddenTrackIds:
            hiddenTrackIds.length === state.hiddenTrackIds.length
              ? state.hiddenTrackIds
              : hiddenTrackIds,
        });
        return mutationOk;
      },
      updateTrackSetDisplay: (id, display) => {
        const state = get();
        const trackSet = getTrackSet(id, state.trackSets);
        if (!trackSet) {
          return mutationError("TRACK_SET_NOT_FOUND", `No track set found for id: ${id}`);
        }
        const members = new Set(trackSet.trackIds);
        const next: AnyTrackInstance[] = [];
        const update = { base: { display } };
        let changed = false;
        for (const track of state.tracks) {
          if (!members.has(track.base.id) || track.base.display === display) {
            next.push(track);
            continue;
          }
          const parsed = getValidatedTrack(
            { ...track, base: { ...track.base, display } },
            state.registry,
          );
          if (!parsed.ok) {
            return parsed;
          }
          next.push(keepUnchangedParts(track, parsed.track, update));
          changed = true;
        }
        if (changed) {
          setState({ tracks: next });
        }
        return mutationOk;
      },
      setTrackVisibility: (id, visible) => {
        const state = get();
        if (!state.tracks.some((track) => track.base.id === id)) {
          return mutationError("TRACK_NOT_FOUND", `No track found for id: ${id}`);
        }
        const hidden = state.hiddenTrackIds.includes(id);
        if (visible === !hidden) {
          return mutationOk;
        }
        setState({
          hiddenTrackIds: visible
            ? state.hiddenTrackIds.filter((value) => value !== id)
            : [...state.hiddenTrackIds, id],
        });
        return mutationOk;
      },
      moveTrackItem: (source, destination) => {
        const state = get();
        const result = getTrackPlacement(state, source, destination);
        if (!result.ok) {
          return result;
        }
        if (result.state) {
          const showMovedTrack =
            source.kind === "track" &&
            destination.trackSetId === undefined &&
            destination.groupWithTrackId === undefined &&
            state.hiddenTrackIds.includes(source.id) &&
            findTrackSet(source.id, state.trackSets) !== undefined;
          setState({
            ...result.state,
            ...ungroupReducedTrackSets(state.trackSets, {
              trackSets: result.state.trackSets,
              hiddenTrackIds: showMovedTrack
                ? state.hiddenTrackIds.filter((id) => id !== source.id)
                : state.hiddenTrackIds,
              pinnedTrackIds: state.pinnedTrackIds,
            }),
          });
        }
        return mutationOk;
      },
      sortTrackSet: (id, rules) => {
        const state = get();
        const blocks = getTrackBlocks(state);
        const block = blocks.find(({ trackSet }) => trackSet?.id === id);
        if (!block) {
          return mutationError("TRACK_SET_NOT_FOUND", "That track set no longer exists.");
        }
        if (block.pinned) {
          return mutationError("INTERACTION_BLOCKED", "Unpin the track set to sort its tracks.");
        }
        const tracks = new Map(state.tracks.map((track) => [getTrackId(track), track]));
        const sortedIds = sortTrackItems(block.trackIds, rules, (trackId) =>
          existing(tracks, trackId),
        );
        if (sortedIds.every((id, index) => id === block.trackIds[index])) {
          return mutationOk;
        }
        return state.reorderTracks(
          blocks.flatMap((item) => (item === block ? sortedIds : item.trackIds)),
        );
      },
      moveTrackSet: (id, direction) => {
        const result = getAdjacentTrackSetPlacement(get(), id, direction);
        if (!result.ok) {
          return result;
        }
        if (result.state) {
          setState(result.state);
        }
        return mutationOk;
      },
      setTracks: (tracks) => {
        const result = getValidatedTracks(tracks, registry);
        if (!result.ok) {
          return result;
        }
        return commitMembership(result.tracks);
      },
      addTrack: (track, index) => {
        const result = getValidatedTrack(track, registry);
        if (!result.ok) {
          return result;
        }
        const validatedTrack = result.track;
        const tracks = [...get().tracks];
        tracks.splice(index ?? tracks.length, 0, validatedTrack);
        return commitMembership(tracks);
      },
      removeTrack: (id) => {
        if (!get().tracks.some((track) => getTrackId(track) === id)) {
          return mutationError("TRACK_NOT_FOUND", `No track found for id: ${id}`);
        }
        const tracks = get().tracks.filter((track) => getTrackId(track) !== id);
        return commitMembership(tracks);
      },
      applyTrackChanges: (changes) => {
        const result = getValidatedTracks(changes.add ?? [], registry);
        if (!result.ok) {
          return result;
        }
        const currentTracks = get().tracks;
        const removeIds = new Set(changes.remove ?? []);
        for (const id of removeIds) {
          if (!currentTracks.some((track) => getTrackId(track) === id)) {
            return mutationError("TRACK_NOT_FOUND", `No track found for id: ${id}`);
          }
        }
        const tracks = [
          ...currentTracks.filter((track) => !removeIds.has(getTrackId(track))),
          ...result.tracks,
        ];
        return commitMembership(tracks);
      },
      reorderTracks: (ids) => {
        const tracksById = new Map(get().tracks.map((track) => [getTrackId(track), track]));
        const result = getValidOrderResult(ids, tracksById);
        if (!result.ok) {
          return result;
        }
        if (!isContiguousOrder(ids, get().trackSets)) {
          return mutationError("INVALID_TRACK_ORDER", "Track set members must remain together.");
        }
        setState(
          getOrderedTracks(
            ids.map((id) => existing(tracksById, id)),
            get().pinnedTrackIds,
            get().trackSets,
          ),
        );
        return mutationOk;
      },
      updateTrack: (id, update) => {
        const currentTrack = get().tracks.find((track) => getTrackId(track) === id);
        if (!currentTrack) {
          return mutationError("TRACK_NOT_FOUND", `No track found for id: ${id}`);
        }
        const currentConfig = isRecord(currentTrack.config) ? currentTrack.config : {};
        const interaction =
          currentTrack.interaction !== undefined || update.interaction !== undefined
            ? { ...currentTrack.interaction, ...update.interaction }
            : undefined;
        const metadata = update.metadata ?? currentTrack.metadata;
        const result = getValidatedTrack(
          {
            ...currentTrack,
            type: currentTrack.type,
            base: {
              ...currentTrack.base,
              ...update.base,
              id: currentTrack.base.id,
            },
            config: { ...currentConfig, ...update.config },
            ...(interaction !== undefined ? { interaction } : {}),
            ...(metadata !== undefined ? { metadata } : {}),
          },
          registry,
        );
        if (!result.ok) {
          return result;
        }
        const updatedTrack = keepUnchangedParts(currentTrack, result.track, update);

        setState((state) => ({
          tracks: state.tracks.map((track) => (getTrackId(track) === id ? updatedTrack : track)),

          order: state.order,
        }));
        return mutationOk;
      },
      getTrack: (id) => get().tracks.find((track) => getTrackId(track) === id),
    };
  });
}

function getOrderedTracks(
  tracks: AnyTrackInstance[],
  pinnedTrackIds: readonly string[],
  trackSets: readonly TrackSet[] = [],
) {
  const ordered = orderTrackSets(tracks, pinnedTrackIds, trackSets);
  return { tracks: ordered, order: ordered.map(getTrackId) };
}

type ValidatedTrackResult =
  | { ok: true; track: AnyTrackInstance }
  | MutationFailure<TrackMutationErrorCode>;
type ValidatedTracksResult =
  | { ok: true; tracks: AnyTrackInstance[] }
  | MutationFailure<TrackMutationErrorCode>;

function getTrackId(track: AnyTrackInstance) {
  return track.base.id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Keeps the current objects for the parts an update leaves out. Validation copies every part,
 * so without this a metadata edit would hand the row a new config and redraw the track.
 */
function keepUnchangedParts(
  current: AnyTrackInstance,
  validated: AnyTrackInstance,
  update: Partial<Record<keyof TrackUpdate<unknown>, unknown>>,
): AnyTrackInstance {
  return {
    ...validated,
    base: update.base === undefined ? current.base : validated.base,
    config: update.config === undefined ? current.config : validated.config,
    ...(update.metadata === undefined && current.metadata !== undefined
      ? { metadata: current.metadata }
      : {}),
    ...(update.interaction === undefined && current.interaction !== undefined
      ? { interaction: current.interaction }
      : {}),
  };
}

function validateTrack(track: AnyTrackInstance, registry: ModuleRegistry): AnyTrackInstance {
  return registry.get(track.type).validate(track);
}

function validateTracks(tracks: AnyTrackInstance[], registry: ModuleRegistry): AnyTrackInstance[] {
  return tracks.map((track) => validateTrack(track, registry));
}

const mutationOk: TrackMutationResult = { ok: true };

function mutationError(
  code: TrackMutationErrorCode,
  error: string,
): MutationFailure<TrackMutationErrorCode> {
  return { ok: false, code, error };
}

function getValidatedTrack(
  track: AnyTrackInstance,
  registry: ModuleRegistry,
): ValidatedTrackResult {
  if (!isRecord(track) || typeof track.type !== "string") {
    return mutationError("INVALID_TRACK", "Track must be an object with a type.");
  }
  if (!registry.modules.some((module) => module.type === track.type)) {
    return mutationError(
      "UNKNOWN_TRACK_MODULE",
      `No track module registered for type: ${track.type}`,
    );
  }
  try {
    return { ok: true, track: validateTrack(track, registry) };
  } catch (error) {
    if (!(error instanceof PublicInputValidationError)) {
      throw error;
    }
    return mutationError("INVALID_TRACK", error.message);
  }
}

function getValidatedTracks(
  tracks: AnyTrackInstance[],
  registry: ModuleRegistry,
): ValidatedTracksResult {
  const validatedTracks: AnyTrackInstance[] = [];
  for (const track of tracks) {
    const result = getValidatedTrack(track, registry);
    if (!result.ok) {
      return result;
    }
    validatedTracks.push(result.track);
  }
  return { ok: true, tracks: validatedTracks };
}

function getUniqueTrackIdsResult(tracks: AnyTrackInstance[]): TrackMutationResult {
  const ids = new Set<string>();
  for (const track of tracks) {
    const id = getTrackId(track);
    if (ids.has(id)) {
      return mutationError("DUPLICATE_TRACK_ID", `Duplicate track id: ${id}`);
    }
    ids.add(id);
  }
  return mutationOk;
}

function assertUniqueTrackIds(tracks: AnyTrackInstance[]) {
  const result = getUniqueTrackIdsResult(tracks);
  if (!result.ok) {
    throw new Error(result.error);
  }
}

function getValidOrderResult(
  ids: string[],
  tracksById: Map<string, AnyTrackInstance>,
): TrackMutationResult {
  if (ids.length !== tracksById.size) {
    return mutationError("INVALID_TRACK_ORDER", "Invalid track order");
  }
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id) || !tracksById.has(id)) {
      return mutationError("INVALID_TRACK_ORDER", "Invalid track order");
    }
    seen.add(id);
  }
  return mutationOk;
}
