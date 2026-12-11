import type { TrackMoveDestination, TrackMoveSource } from "../../state/trackPlacement";
import { canTransferTrack, getTrackBlocks } from "../../state/trackSets";
import type { TrackBlock } from "../../state/trackSets";
import type { TrackStore } from "../../state/trackStore";
import type { TrackLayout } from "../layout/trackLayout";
import { getTrackLayoutSnapshot } from "../layout/useTrackLayout";
import { existing } from "../../../invariants";

// The top and bottom edge bands select a standalone destination instead of membership.
const TRACK_SET_EDGE_DROP_ZONE = 6;
// The middle half offers grouping; the outer quarters remain reorder targets.
const TRACK_GROUP_EDGE_RATIO = 0.25;

export type DragBlock = TrackBlock & {
  title: string;
  rows: TrackLayout[];
  y: number;
  end: number;
};

export type TrackDrop = {
  destination: TrackMoveDestination;
  y: number;
  label: string;
} & ({ kind: "move" } | { kind: "group"; target: { id: string; y: number; height: number } });

export function getDragBlocks(state: TrackStore, titleSize: number): DragBlock[] {
  const layout = getTrackLayoutSnapshot(state, titleSize);
  const rows = new Map(layout.trackLayouts.map((row) => [row.id, row]));
  const headers = new Map(layout.trackSetLayouts.map((header) => [header.id, header]));
  const tracks = new Map(state.tracks.map((track) => [track.base.id, track]));

  return getTrackBlocks(state).flatMap((block) => {
    const header = block.trackSet ? headers.get(block.id) : undefined;
    const row = rows.get(block.id);
    const span = header
      ? { y: header.y, end: header.y + header.height }
      : row && { y: row.y, end: row.y + row.wrapperHeight };
    if (!span) {
      return [];
    }

    return [
      {
        ...block,
        y: span.y,
        title: block.trackSet?.title ?? existing(tracks, block.id).base.title,
        rows: block.trackIds.flatMap((id) => rows.get(id) ?? []),
        end: span.end,
      },
    ];
  });
}

export function getDragSourceBounds(blocks: DragBlock[], source: TrackMoveSource) {
  const block = blocks.find((block) =>
    source.kind === "set" ? block.trackSet?.id === source.id : block.trackIds.includes(source.id),
  );
  if (!block || block.pinned) {
    return;
  }
  if (source.kind === "set") {
    return { y: block.y, height: block.end - block.y };
  }

  const row = block.rows.find((row) => row.id === source.id);
  if (row) {
    return { y: row.y, height: row.wrapperHeight };
  }
}

export function getTrackDrop(
  blocks: DragBlock[],
  source: TrackMoveSource,
  y: number,
): TrackDrop | null {
  const sourceBlock =
    source.kind === "track"
      ? blocks.find((block) => block.trackIds.includes(source.id))
      : undefined;
  // A child of the first set can leave it through a small band above the SVG.
  if (
    y < 0 &&
    (y < -TRACK_SET_EDGE_DROP_ZONE || sourceBlock !== blocks[0] || !sourceBlock?.trackSet)
  ) {
    return null;
  }

  // The current set owns its full bounds, including edges shared with neighboring blocks.
  const drop =
    sourceBlock?.trackSet && !sourceBlock.pinned && y >= sourceBlock.y && y <= sourceBlock.end
      ? insideDrop(sourceBlock, y, true)
      : findTrackDrop(blocks, source, y);
  if (!drop || source.kind === "set") {
    return drop;
  }

  const targetSet = blocks.find((block) => block.id === drop.destination.trackSetId)?.trackSet;
  if (!canTransferTrack(sourceBlock?.trackSet, targetSet)) {
    return null;
  }
  if (drop.kind === "move" && !targetSet && sourceBlock?.trackSet) {
    return { ...drop, label: "Move out of track set" };
  }
  return drop;
}

function findTrackDrop(blocks: DragBlock[], source: TrackMoveSource, y: number): TrackDrop | null {
  for (const [index, block] of blocks.entries()) {
    if (y > block.end) {
      continue;
    }
    if (y < block.y) {
      return outsideDrop(blocks, source, index);
    }

    const edge = y < (block.y + block.end) / 2 ? index : index + 1;
    if (source.kind === "set") {
      return outsideDrop(blocks, source, edge);
    }
    if (block.pinned) {
      return y >= block.end - TRACK_SET_EDGE_DROP_ZONE
        ? outsideDrop(blocks, source, index + 1)
        : null;
    }
    if (!block.trackSet) {
      const inset = (block.end - block.y) * TRACK_GROUP_EDGE_RATIO;
      if (block.id !== source.id && y > block.y + inset && y < block.end - inset) {
        return {
          kind: "group",
          destination: { groupWithTrackId: block.id },
          y: block.y,
          label: `Create track set with ${block.title}`,
          target: { id: block.id, y: block.y, height: block.end - block.y },
        };
      }
      return outsideDrop(blocks, source, edge);
    }
    if (y <= block.y + TRACK_SET_EDGE_DROP_ZONE) {
      return outsideDrop(blocks, source, index);
    }
    if (block.rows.length && y >= block.end - TRACK_SET_EDGE_DROP_ZONE) {
      return outsideDrop(blocks, source, index + 1);
    }

    return insideDrop(block, y);
  }
  return outsideDrop(blocks, source, blocks.length);
}

function outsideDrop(
  blocks: DragBlock[],
  source: TrackMoveSource,
  index: number,
): TrackDrop | null {
  const next = blocks[index];
  if (next?.pinned) {
    return null;
  }

  return {
    kind: "move",
    destination: { beforeTrackId: next?.trackIds[0] },
    y: next?.y ?? blocks.at(-1)?.end ?? 0,
    label: source.kind === "set" ? "Move track set here" : "Move track here",
  };
}

function insideDrop(block: DragBlock, y: number, reordering = false): TrackDrop | null {
  if (!block.rows.length) {
    return {
      kind: "move",
      destination: {
        trackSetId: block.id,
        beforeTrackId: block.rows.length ? block.trackIds[0] : undefined,
      },
      y: (block.y + block.end) / 2,
      label: `Add to track set: ${block.title}`,
    };
  }

  const row = block.rows.find((row) => y <= row.y + row.wrapperHeight);
  if (!row) {
    return null;
  }
  const before = y < row.y + row.wrapperHeight / 2;
  return {
    kind: "move",
    destination: {
      trackSetId: block.id,
      beforeTrackId: before ? row.id : block.trackIds[block.trackIds.indexOf(row.id) + 1],
    },
    y: before ? row.y : row.y + row.wrapperHeight,
    label: reordering
      ? `Reorder within track set: ${block.title}`
      : `Move to track set: ${block.title}`,
  };
}
