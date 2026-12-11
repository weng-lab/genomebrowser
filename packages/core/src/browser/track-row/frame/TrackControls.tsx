import { useShallow } from "zustand/react/shallow";
import { memo, useRef, useState } from "react";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import { ControlTooltip } from "../ControlTooltip";
import { ControlActions, ControlActionsPopover } from "../ControlActions";
import type { ControlAction } from "../ControlActions";
import { useTrackDrag } from "../reorder/trackDragContext";
import type { DrawnTrack } from "../../../modules/types";
import { findTrackSet, isTrackPinned, getTrackBlocks } from "../../state/trackSets";

import {
  useSettingsStore,
  useTrackMutationGate,
  useGenomeBrowser,
} from "../../state/browserContextState";
import { BottomIcon, SettingsIcon, TopIcon } from "./icons";

// Region-only redraws must not rebuild the controls and their MUI subtree.
export const TrackControls = memo(function TrackControls({
  track,
  marginWidth,
  wrapperHeight,
  compact,
}: {
  track: DrawnTrack;
  marginWidth: number;
  wrapperHeight: number;
  compact: boolean;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const bar = useRef<SVGForeignObjectElement>(null);
  const [anchor, setAnchor] = useState<SVGElement | null>(null);
  const startDrag = useTrackDrag();
  const openSettings = useSettingsStore((state) => state.openSettings);
  const moveTrackItem = useTrackStore((state) => state.moveTrackItem);
  const trackSetId = useTrackStore((state) => findTrackSet(track.base.id, state.trackSets)?.id);
  const { isInteractionBlocked, runTrackMutation } = useTrackMutationGate();
  const trackId = track.base.id;
  const isPinned = useTrackStore((state) =>
    isTrackPinned(trackId, state.trackSets, state.pinnedTrackIds),
  );
  const scope = useTrackStore(
    useShallow((state) => {
      const trackSet = findTrackSet(trackId, state.trackSets);
      if (trackSet) {
        const members = new Set(trackSet.trackIds);
        return state.order.filter((id) => members.has(id));
      }
      return getTrackBlocks(state)
        .filter((block) => !block.pinned)
        .flatMap((block) => block.trackIds);
    }),
  );
  const index = scope.indexOf(trackId);
  const canMove = !isInteractionBlocked && !isPinned;
  const canMoveTop = canMove && index >= 0 && trackId !== scope[0];
  const canMoveBottom = canMove && index >= 0 && trackId !== scope.at(-1);
  const moveTrack = (target: "top" | "bottom") => {
    runTrackMutation(() =>
      moveTrackItem(
        { kind: "track", id: trackId },
        { trackSetId, beforeTrackId: target === "top" ? scope[0] : undefined },
      ),
    );
  };

  const showActions = () => setAnchor(bar.current);
  const actions: ControlAction[] = [
    {
      label: `Settings for ${track.base.title}`,
      icon: <SettingsIcon width={16} height={16} fill="currentColor" />,
      run: () => {
        setAnchor(null);
        const rect = bar.current?.getBoundingClientRect();
        openSettings(trackId, { x: rect?.right ?? 0, y: rect?.top ?? 0 });
      },
    },
    {
      label: `Move ${track.base.title} to top`,
      icon: <TopIcon width={16} height={16} fill="currentColor" />,
      disabled: !canMoveTop,
      run: () => {
        setAnchor(null);
        moveTrack("top");
      },
    },
    {
      label: `Move ${track.base.title} to bottom`,
      icon: <BottomIcon width={16} height={16} fill="currentColor" />,
      disabled: !canMoveBottom,
      run: () => {
        setAnchor(null);
        moveTrack("bottom");
      },
    },
  ];

  return (
    <g>
      <foreignObject
        ref={bar}
        x={0}
        y={2}
        width={marginWidth}
        height={Math.max(1, wrapperHeight - 4)}
        style={{ touchAction: canMove ? "none" : "auto" }}
        onPointerDown={(event) => {
          if (!canMove) {
            return;
          }
          const button = event.target instanceof Element ? event.target.closest("button") : null;
          // The bar captures the pointer, so activate an inline button only on a short click.
          const activateButton =
            button && !button.disabled
              ? () => {
                  button.focus();
                  button.click();
                }
              : undefined;
          startDrag({ kind: "track", id: trackId }, event, compact ? showActions : activateButton);
        }}
      >
        <Box
          sx={{
            height: "100%",
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 0.5,
            bgcolor: "action.hover",
            "&:hover": { bgcolor: "action.selected" },
            cursor: canMove ? "grab" : "default",
            ...(canMove && { "& button": { cursor: "inherit" } }),
          }}
        >
          {compact ? (
            <ControlTooltip
              title={`Actions for ${track.base.title}`}
              disabled={Boolean(anchor)}
              placement="right"
            >
              <IconButton
                size="small"
                aria-label={`Actions for track ${track.base.title}`}
                aria-haspopup="dialog"
                aria-expanded={Boolean(anchor)}
                onClick={(event) => {
                  if (event.detail === 0 || !canMove) {
                    showActions();
                  }
                }}
                sx={{ width: "100%", height: "100%", p: 0, borderRadius: 0.5 }}
              >
                <svg width={16} height={16} viewBox="0 0 24 24" fill="currentColor">
                  <circle cx={12} cy={5} r={1.5} />
                  <circle cx={12} cy={12} r={1.5} />
                  <circle cx={12} cy={19} r={1.5} />
                </svg>
              </IconButton>
            </ControlTooltip>
          ) : (
            <ControlActions
              label={`Controls for ${track.base.title}`}
              actions={actions}
              size={22}
            />
          )}
        </Box>
      </foreignObject>
      <ControlActionsPopover
        label={`Actions for track ${track.base.title}`}
        anchor={anchor}
        onClose={() => setAnchor(null)}
        actions={actions}
      />
    </g>
  );
});
