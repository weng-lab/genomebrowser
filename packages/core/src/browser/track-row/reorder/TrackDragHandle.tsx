import type { PointerEvent, ReactNode } from "react";
import type { DrawnTrack } from "../../../modules/types";
import { isTrackPinned } from "../../state/trackSets";
import { useTrackMutationGate, useGenomeBrowser } from "../../state/browserContextState";
import { useTrackDrag } from "./trackDragContext";

/** Keep movement-permission subscriptions outside the row's scientific content. */
export function TrackDragHandle({
  track,
  children,
}: {
  track: DrawnTrack;
  children: (drag: {
    onDragPointerDown?: (event: PointerEvent<SVGRectElement>) => void;
  }) => ReactNode;
}) {
  const startDrag = useTrackDrag();
  const { useTrackStore } = useGenomeBrowser();
  const { isInteractionBlocked } = useTrackMutationGate();
  const pinned = useTrackStore((state) =>
    isTrackPinned(track.base.id, state.trackSets, state.pinnedTrackIds),
  );
  const onDragPointerDown =
    pinned || isInteractionBlocked
      ? undefined
      : (event: PointerEvent<SVGRectElement>) =>
          startDrag({ kind: "track", id: track.base.id }, event);
  return <g>{children({ onDragPointerDown })}</g>;
}
