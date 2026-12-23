import {
  getTrackBlocks,
  type TrackBlock,
  type TrackMoveDestination,
  type TrackMoveSource,
  type TrackSet,
  type TrackStore,
} from "@weng-lab/genomebrowser";

/**
 * A block of the track list as it is laid out, in pixels down the list: a track on its own, or
 * a set's header and its tracks. `rows` are a set's shown tracks, none while it is collapsed.
 */
export type ListBlock = TrackBlock & {
  title: string;
  top: number;
  bottom: number;
  rows: readonly { id: string; top: number; bottom: number }[];
};

/**
 * Where a dragged track or set would go, what the move does, and how the list marks it: a line
 * at `y`, inset inside a set, or a box around the row it would join.
 */
export type TrackListDrop = {
  destination: TrackMoveDestination;
  label: string;
  marker:
    | { kind: "line"; y: number; inset: boolean }
    | { kind: "box"; top: number; bottom: number };
};

// An expanded set's top and bottom bands place a track beside the set rather than in it.
const SET_EDGE = 8;
// A row's middle half joins it, and its outer quarters place a track beside it.
const JOIN_EDGE_RATIO = 0.25;

/**
 * Where a drag at `y` would put `source`, by the browser's own drag rules: between blocks, or
 * between a set's tracks; a track over the middle of a track on its own groups the two in a new
 * set, and over a collapsed set joins it. A track's own set takes all of its bounds, so the
 * track reorders within it until dragged out past its edges. Nothing goes above pinned blocks,
 * into a pinned set, or into or out of a set that keeps its tracks.
 */
export function getTrackListDrop(
  blocks: readonly ListBlock[],
  source: TrackMoveSource,
  y: number,
): TrackListDrop | null {
  const sourceBlock = blocks.find((block) =>
    source.kind === "set" ? block.trackSet?.id === source.id : block.trackIds.includes(source.id),
  );
  if (!sourceBlock || sourceBlock.pinned) return null;
  const ownSet =
    source.kind === "track" &&
    sourceBlock.trackSet !== undefined &&
    y >= sourceBlock.top &&
    y <= sourceBlock.bottom;
  const drop = ownSet ? insideDrop(sourceBlock, y, true) : findDrop(blocks, source, y);
  if (!drop || source.kind === "set") return drop;

  const targetSet = blocks.find(
    ({ trackSet }) => trackSet && trackSet.id === drop.destination.trackSetId,
  )?.trackSet;
  if (!canTransferTrack(sourceBlock.trackSet, targetSet)) return null;
  if (sourceBlock.trackSet && !targetSet && drop.destination.groupWithTrackId === undefined)
    return { ...drop, label: "Move out of track set" };
  return drop;
}

function findDrop(
  blocks: readonly ListBlock[],
  source: TrackMoveSource,
  y: number,
): TrackListDrop | null {
  for (const [index, block] of blocks.entries()) {
    if (y > block.bottom) continue;
    if (y < block.top) return outsideDrop(blocks, source, index);

    const edge = y < (block.top + block.bottom) / 2 ? index : index + 1;
    if (source.kind === "set") return outsideDrop(blocks, source, edge);
    const expandedSet = block.trackSet !== undefined && block.rows.length > 0;
    const band = expandedSet ? SET_EDGE : (block.bottom - block.top) * JOIN_EDGE_RATIO;
    if (block.pinned)
      return y >= block.bottom - band ? outsideDrop(blocks, source, index + 1) : null;
    if (y <= block.top + band) return outsideDrop(blocks, source, index);
    if (y >= block.bottom - band) return outsideDrop(blocks, source, index + 1);
    if (expandedSet) return insideDrop(block, y);
    const box = { kind: "box", top: block.top, bottom: block.bottom } as const;
    if (block.trackSet)
      return {
        destination: { trackSetId: block.id },
        label: `Move to track set: ${block.title}`,
        marker: box,
      };
    if (block.id === source.id) return outsideDrop(blocks, source, edge);
    return {
      destination: { groupWithTrackId: block.id },
      label: `Create track set with ${block.title}`,
      marker: box,
    };
  }
  return outsideDrop(blocks, source, blocks.length);
}

/** Before the block at `index`, or after the last one. */
function outsideDrop(
  blocks: readonly ListBlock[],
  source: TrackMoveSource,
  index: number,
): TrackListDrop | null {
  const next = blocks[index];
  if (next?.pinned) return null;
  return {
    destination: { beforeTrackId: next?.trackIds[0] },
    label: source.kind === "set" ? "Move track set here" : "Move track here",
    marker: { kind: "line", y: between(blocks[index - 1]?.bottom, next?.top), inset: false },
  };
}

/** Between two of an expanded set's tracks, or before its first or after its last. */
function insideDrop(block: ListBlock, y: number, reordering = false): TrackListDrop | null {
  const { rows } = block;
  const row = rows.find(({ bottom }) => y <= bottom) ?? rows.at(-1);
  if (!row) return null;
  const index = rows.indexOf(row);
  const before = y < (row.top + row.bottom) / 2;
  return {
    destination: {
      trackSetId: block.id,
      beforeTrackId: before ? row.id : block.trackIds[block.trackIds.indexOf(row.id) + 1],
    },
    label: reordering
      ? `Reorder within track set: ${block.title}`
      : `Move to track set: ${block.title}`,
    marker: {
      kind: "line",
      y: before
        ? between(rows[index - 1]?.bottom, row.top)
        : between(row.bottom, rows[index + 1]?.top),
      inset: true,
    },
  };
}

/** The middle of the gap between two edges, or the one edge there is. */
function between(above: number | undefined, below: number | undefined) {
  if (above === undefined) return below ?? 0;
  return below === undefined ? above : (above + below) / 2;
}

/** As core's own rule: a set that keeps its tracks lets none leave, and one that keeps them out lets none in. */
function canTransferTrack(from: TrackSet | undefined, to: TrackSet | undefined) {
  return (
    from?.id === to?.id || (from?.allowTrackTransfer !== false && to?.allowTrackTransfer !== false)
  );
}

/**
 * Where moving `source` one place up (`-1`) or down (`1`) from the keyboard puts it: a track in
 * a set past its neighbor in the set, and a track on its own or a set past the next block. It
 * never moves a track into or out of a set, which its menu does, nor anything above pinned
 * blocks. Undefined when it can't move that way.
 */
export function getTrackStep(
  blocks: readonly TrackBlock[],
  source: TrackMoveSource,
  direction: -1 | 1,
): TrackMoveDestination | undefined {
  const index = blocks.findIndex((block) =>
    source.kind === "set" ? block.trackSet?.id === source.id : block.trackIds.includes(source.id),
  );
  const block = blocks[index];
  if (!block || block.pinned) return;
  if (source.kind === "track" && block.trackSet) {
    const members = block.trackIds;
    const place = members.indexOf(source.id);
    if (direction < 0)
      return place > 0 ? { trackSetId: block.id, beforeTrackId: members[place - 1] } : undefined;
    return place < members.length - 1
      ? { trackSetId: block.id, beforeTrackId: members[place + 2] }
      : undefined;
  }
  if (direction < 0) {
    const previous = blocks[index - 1];
    return previous && !previous.pinned ? { beforeTrackId: previous.trackIds[0] } : undefined;
  }
  if (!blocks[index + 1]) return;
  return { beforeTrackId: blocks[index + 2]?.trackIds[0] };
}

/**
 * Where a track or set is now, for screen readers after a move: its place among the list's
 * blocks, or a track's among its set's tracks.
 */
export function placeMessage(
  state: Pick<TrackStore, "order" | "trackSets" | "pinnedTrackIds">,
  source: TrackMoveSource,
  title: string,
) {
  const blocks = getTrackBlocks(state);
  const index = blocks.findIndex((block) =>
    source.kind === "set" ? block.trackSet?.id === source.id : block.trackIds.includes(source.id),
  );
  const block = blocks[index];
  if (!block) return `Moved ${title}.`;
  if (source.kind === "track" && block.trackSet)
    return `Moved ${title} to place ${block.trackIds.indexOf(source.id) + 1} of ${block.trackIds.length} in track set ${block.trackSet.title}.`;
  return `Moved ${title} to place ${index + 1} of ${blocks.length}.`;
}

/** The keyboard shortcuts that move a row one place, for `aria-keyshortcuts`. */
export const moveShortcuts = "Alt+Shift+ArrowUp Alt+Shift+ArrowDown";

/** Which way a key moves a row: Alt+Shift+ArrowUp or ArrowDown (Option+Shift on a Mac). */
export function moveDirection(event: {
  altKey: boolean;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  key: string;
}): -1 | 1 | undefined {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowUp") return -1;
  if (event.key === "ArrowDown") return 1;
}
