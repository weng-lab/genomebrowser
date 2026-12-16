import { z } from "zod";
import type { AnyTrackInstance, TrackMutationResult } from "../../modules/types";

export type TrackSet = Readonly<{
  id: string;
  title: string;
  trackIds: readonly string[];
  visible: boolean;
  /** Allow individual tracks to enter or leave this set. Omitted means true. */
  allowTrackTransfer?: boolean;
}>;

export type TrackSetInput = Omit<TrackSet, "visible"> & { visible?: boolean };

export type TrackSetOrder = {
  order: readonly string[];
  trackSets: readonly TrackSet[];
  pinnedTrackIds: readonly string[];
};

/** One indivisible item in the top-level order: a track set or a standalone track. */
export type TrackBlock = {
  id: string;
  trackSet?: TrackSet;
  trackIds: string[];
  pinned: boolean;
};

const schema = z.strictObject({
  id: z.string().min(1),
  title: z.string().trim().min(1),
  trackIds: z.array(z.string().min(1)).min(1),
  visible: z.boolean().default(true),
  allowTrackTransfer: z.boolean().optional(),
});

export function parseTrackSet(input: TrackSetInput) {
  return schema.safeParse(input);
}

export function validateTrackSets(
  trackSets: readonly TrackSet[],
  tracks: readonly AnyTrackInstance[],
): TrackMutationResult {
  const trackIds = new Set(tracks.map((track) => track.base.id));
  const setIds = new Set<string>();
  const members = new Set<string>();

  for (const trackSet of trackSets) {
    if (setIds.has(trackSet.id) || trackIds.has(trackSet.id)) {
      return {
        ok: false,
        code: "INVALID_TRACK_SET",
        error: `Duplicate track set id: ${trackSet.id}`,
      };
    }
    setIds.add(trackSet.id);

    for (const id of trackSet.trackIds) {
      if (!trackIds.has(id)) {
        return { ok: false, code: "TRACK_NOT_FOUND", error: `No track found for id: ${id}` };
      }
      if (members.has(id)) {
        return {
          ok: false,
          code: "INVALID_TRACK_SET",
          error: `Track already belongs to a track set: ${id}`,
        };
      }
      members.add(id);
    }
  }
  return { ok: true };
}

/** Point lookups use this helper; bulk operations build the same index once. */
export function findTrackSet(trackId: string, trackSets: readonly TrackSet[]) {
  return trackSets.find((trackSet) => trackSet.trackIds.includes(trackId));
}

/** Resolve an ID from an already validated track order or set membership. */
export function requireTrackItem<T extends AnyTrackInstance | TrackSet>(
  byId: ReadonlyMap<string, T>,
  id: string,
): T {
  const item = byId.get(id);
  if (!item) {
    throw new Error(`No track or track set found for id: ${id}`);
  }
  return item;
}

export function getTrackSet(id: string, trackSets: readonly TrackSet[]) {
  return trackSets.find((trackSet) => trackSet.id === id);
}

/** Reordering within the same set never changes membership. */
export function canTransferTrack(source: TrackSet | undefined, target: TrackSet | undefined) {
  return (
    source?.id === target?.id ||
    (source?.allowTrackTransfer !== false && target?.allowTrackTransfer !== false)
  );
}

export function indexTrackSets(trackSets: readonly TrackSet[]) {
  const byTrackId = new Map<string, TrackSet>();
  for (const trackSet of trackSets) {
    for (const id of trackSet.trackIds) {
      byTrackId.set(id, trackSet);
    }
  }
  return byTrackId;
}

export function isTrackSetPinned(trackSet: TrackSet | undefined, pinned: ReadonlySet<string>) {
  return trackSet ? hasPinnedTrack(trackSet.trackIds, pinned) : false;
}

export function isTrackPinned(
  trackId: string,
  trackSets: readonly TrackSet[],
  pinnedTrackIds: readonly string[],
) {
  const pinned = new Set(pinnedTrackIds);
  return pinned.has(trackId) || isTrackSetPinned(findTrackSet(trackId, trackSets), pinned);
}

export function getToggledTrackPins(state: TrackSetOrder, trackIds: readonly string[]) {
  const members = new Set(trackIds);
  const pinned = new Set(state.pinnedTrackIds);
  if (hasPinnedTrack(trackIds, pinned)) {
    return state.pinnedTrackIds.filter((id) => !members.has(id));
  }
  return [...state.pinnedTrackIds, ...state.order.filter((id) => members.has(id))];
}

export function isTrackVisible(
  id: string,
  trackSets: readonly TrackSet[],
  hiddenIds: readonly string[],
) {
  return !hiddenIds.includes(id) && (findTrackSet(id, trackSets)?.visible ?? true);
}

/** Membership and pinning are resolved once, shared by ordering, movement and dragging. */
export function getTrackBlocks(state: TrackSetOrder): TrackBlock[] {
  const byTrackId = indexTrackSets(state.trackSets);
  const pinned = new Set(state.pinnedTrackIds);
  const blocks = new Map<string, TrackBlock>();

  for (const id of state.order) {
    const trackSet = byTrackId.get(id);
    const blockId = trackSet?.id ?? id;
    let block = blocks.get(blockId);
    if (!block) {
      block = {
        id: blockId,
        trackSet,
        trackIds: [],
        pinned: trackSet ? isTrackSetPinned(trackSet, pinned) : pinned.has(id),
      };
      blocks.set(blockId, block);
    }
    block.trackIds.push(id);
  }
  return [...blocks.values()];
}

type TrackMembership = {
  trackSets: readonly TrackSet[];
  hiddenTrackIds: readonly string[];
  pinnedTrackIds: readonly string[];
};

/** Reconcile track-set membership and child visibility with the tracks that still exist. */
export function retainTrackMembership(
  tracks: readonly AnyTrackInstance[],
  membership: TrackMembership,
): TrackMembership {
  const ids = new Set(tracks.map((track) => track.base.id));
  const hiddenTrackIds = membership.hiddenTrackIds.filter((id) => ids.has(id));
  return ungroupReducedTrackSets(membership.trackSets, {
    pinnedTrackIds: membership.pinnedTrackIds,
    trackSets: retainTrackSets(membership.trackSets, ids),
    hiddenTrackIds:
      hiddenTrackIds.length === membership.hiddenTrackIds.length
        ? membership.hiddenTrackIds
        : hiddenTrackIds,
  });
}

function retainTrackSets(trackSets: readonly TrackSet[], ids: ReadonlySet<string>) {
  if (trackSets.every((trackSet) => trackSet.trackIds.every((id) => ids.has(id)))) {
    return trackSets;
  }

  return trackSets.flatMap((trackSet) => {
    const trackIds = trackSet.trackIds.filter((id) => ids.has(id));
    return trackIds.length ? [{ ...trackSet, trackIds }] : [];
  });
}

/** Ungroup parents reduced to one member, showing the survivor and preserving its pin priority. */
export function ungroupReducedTrackSets(previous: readonly TrackSet[], next: TrackMembership) {
  if (next.trackSets === previous) {
    return next;
  }
  const previousById = new Map(previous.map((trackSet) => [trackSet.id, trackSet]));
  const reduced = next.trackSets.filter(
    (trackSet) =>
      trackSet.trackIds.length === 1 && (previousById.get(trackSet.id)?.trackIds.length ?? 0) > 1,
  );
  if (!reduced.length) {
    return next;
  }

  const removed = new Set(reduced.map((trackSet) => trackSet.id));
  const hidden = new Set(next.hiddenTrackIds);
  const pinTransfers = new Map<string, string>();
  const pinPriority = new Map(next.pinnedTrackIds.map((id, index) => [id, index]));
  for (const trackSet of reduced) {
    const survivor = trackSet.trackIds[0];
    hidden.delete(survivor);
    const original = requireTrackItem(previousById, trackSet.id);
    let firstPin: string | undefined;
    let firstPriority = Infinity;
    for (const id of original.trackIds) {
      const priority = pinPriority.get(id);
      if (priority !== undefined && priority < firstPriority) {
        firstPin = id;
        firstPriority = priority;
      }
    }
    if (firstPin && firstPin !== survivor) {
      pinTransfers.set(firstPin, survivor);
    }
  }

  // Keep the parent's earliest pin priority, even if that member was deleted.
  const transferredPins = new Set(pinTransfers.values());
  const pinnedTrackIds = pinTransfers.size
    ? next.pinnedTrackIds.flatMap((id) => {
        const survivor = pinTransfers.get(id);
        return survivor ? [id, survivor] : transferredPins.has(id) ? [] : [id];
      })
    : next.pinnedTrackIds;
  return {
    trackSets: next.trackSets.filter((trackSet) => !removed.has(trackSet.id)),
    hiddenTrackIds: hidden.size === next.hiddenTrackIds.length ? next.hiddenTrackIds : [...hidden],
    pinnedTrackIds,
  };
}

/** A track ID must identify exactly one track before it can be used for ordering or updates. */
export function validateTrackIds(tracks: readonly AnyTrackInstance[]): TrackMutationResult {
  const ids = new Set<string>();
  for (const track of tracks) {
    const id = track.base.id;
    if (ids.has(id)) {
      return { ok: false, code: "DUPLICATE_TRACK_ID", error: `Duplicate track id: ${id}` };
    }
    ids.add(id);
  }
  return { ok: true };
}

/** Order whole blocks by their earliest pin, preserving member order and track identities. */
export function getOrderedTracks<T extends AnyTrackInstance>(
  tracks: readonly T[],
  pinnedTrackIds: readonly string[],
  trackSets: readonly TrackSet[],
) {
  const byId = new Map(tracks.map((track) => [track.base.id, track]));
  if (byId.size !== tracks.length) {
    const result = validateTrackIds(tracks);
    if (!result.ok) {
      throw new Error(result.error);
    }
  }
  const pinOrder = new Map([...new Set(pinnedTrackIds)].map((id, index) => [id, index]));
  const blocks = getTrackBlocks({
    order: [...byId.keys()],
    trackSets,
    pinnedTrackIds,
  });
  const ranked = blocks.map(({ trackIds }) => ({
    trackIds,
    priority: trackIds.reduce(
      (first, id) => Math.min(first, pinOrder.get(id) ?? Infinity),
      Infinity,
    ),
  }));
  ranked.sort(({ priority: first }, { priority: second }) => {
    // Infinity - Infinity is NaN, so equal priorities compare as 0 first.
    return first === second ? 0 : first - second;
  });
  const order = ranked.flatMap(({ trackIds }) => trackIds);
  return { tracks: order.map((id) => requireTrackItem(byId, id)), order };
}

export function isContiguousOrder(ids: readonly string[], trackSets: readonly TrackSet[]) {
  const byTrackId = indexTrackSets(trackSets);
  const completed = new Set<string>();
  let previous: string | undefined;

  for (const id of ids) {
    const current = byTrackId.get(id)?.id;
    if (current !== previous && previous !== undefined) {
      completed.add(previous);
    }
    if (current !== undefined && completed.has(current)) {
      return false;
    }
    previous = current;
  }
  return true;
}

function hasPinnedTrack(trackIds: readonly string[], pinned: ReadonlySet<string>) {
  return trackIds.some((id) => pinned.has(id));
}
