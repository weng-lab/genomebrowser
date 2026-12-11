import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useShallow } from "zustand/react/shallow";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import { ControlTooltip } from "./ControlTooltip";
import { useTheme } from "@mui/material/styles";
import {
  useGenomeBrowser,
  useSettingsStore,
  useTrackMutationGate,
} from "../state/browserContextState";
import { getTrackSet, getToggledTrackPins, isTrackSetPinned } from "../state/trackSets";
import type { TrackSet } from "../state/trackSets";
import { getTrackSetMovement } from "../state/trackPlacement";
import { useTrackDrag } from "./reorder/trackDragContext";
import { TRACK_SET_GUTTER_WIDTH } from "./layout/trackLayout";
import type { TrackSetLayout } from "./layout/trackLayout";
import { ControlActionsPopover } from "./ControlActions";
import type { ControlAction } from "./ControlActions";
import { SettingsIcon, MoveUpIcon, MoveDownIcon } from "./frame/icons";
import type { TrackMutationResult } from "../../modules/types";

type MenuPosition = { left: number; top: number };

/** Owns the bracket and its menu lifetime; commands remain with the track store. */
export function TrackSetGutter({ layout }: { layout: TrackSetLayout }) {
  const { useTrackStore } = useGenomeBrowser();
  const trackSet = useTrackStore((state) => getTrackSet(layout.id, state.trackSets));
  const pinned = useTrackStore((state) =>
    isTrackSetPinned(getTrackSet(layout.id, state.trackSets), new Set(state.pinnedTrackIds)),
  );
  const { isInteractionBlocked: busy } = useTrackMutationGate();
  const [anchor, setAnchor] = useState<MenuPosition | null>(null);
  const [quickAnchor, setQuickAnchor] = useState<SVGElement | null>(null);
  if (!trackSet) {
    return null;
  }

  const showMenu = (element: SVGElement) => {
    element.focus();
    const bounds = element.getBoundingClientRect();
    setAnchor({ left: bounds.right, top: bounds.top });
  };
  return (
    <>
      <TrackSetBracket
        layout={layout}
        trackSet={trackSet}
        busy={busy}
        pinned={pinned}
        menuOpen={!!anchor || !!quickAnchor}
        showMenu={showMenu}
        showActions={setQuickAnchor}
      />
      {quickAnchor && (
        <TrackSetQuickActions
          trackSet={trackSet}
          anchor={quickAnchor}
          onClose={() => setQuickAnchor(null)}
        />
      )}
      {anchor && (
        <TrackSetActionsMenu trackSet={trackSet} anchor={anchor} onClose={() => setAnchor(null)} />
      )}
    </>
  );
}

type GutterControlProps = {
  trackSet: TrackSet;
  menuOpen: boolean;
  showMenu: (element: SVGElement) => void;
  toggle: () => TrackMutationResult;
  showActions: (element: SVGElement) => void;
  height: number;
  busy: boolean;
  pinned: boolean;
};

function TrackSetBracket({
  layout,
  trackSet,
  busy,
  pinned,
  menuOpen,
  showMenu,
  showActions,
}: {
  layout: TrackSetLayout;
  trackSet: TrackSet;
  busy: boolean;
  pinned: boolean;
  menuOpen: boolean;
  showMenu: (element: SVGElement) => void;
  showActions: (element: SVGElement) => void;
}) {
  const theme = useTheme();
  const startDrag = useTrackDrag();
  const { useTrackStore } = useGenomeBrowser();
  const update = useTrackStore((state) => state.updateTrackSet);
  const toggle = () => update(trackSet.id, { visible: true });
  const keyboardMenu = (event: KeyboardEvent<SVGElement>) => handleMenuKey(event, showMenu);
  return (
    <Box
      component="g"
      data-track-set-id={trackSet.id}
      data-track-export-exclude=""
      transform={`translate(0,${layout.y})`}
      style={{ fontFamily: theme.typography.fontFamily }}
      sx={{ color: "text.secondary", "&:hover, &:focus-within": { color: "primary.main" } }}
    >
      <rect
        width={TRACK_SET_GUTTER_WIDTH}
        height={layout.height}
        fill={theme.palette.background.paper}
        pointerEvents="none"
      />
      <ControlTooltip title={trackSet.title} disabled={menuOpen}>
        <g
          role="button"
          tabIndex={busy || pinned ? -1 : 0}
          aria-label={`Move track set ${trackSet.title}`}
          aria-haspopup="menu"
          aria-disabled={busy || pinned}
          data-track-set-drag-handle={trackSet.id}
          onPointerDown={(event) => startDrag({ kind: "set", id: trackSet.id }, event)}
          onKeyDown={keyboardMenu}
          onContextMenu={(event) => {
            event.preventDefault();
            showMenu(event.currentTarget);
          }}
          style={{
            cursor: busy || pinned ? "default" : "grab",
            touchAction: "none",
            outline: "none",
          }}
        >
          <rect width={TRACK_SET_GUTTER_WIDTH} height={layout.height} fill="transparent" />
          <path
            data-track-set-bracket={trackSet.id}
            d={`M12 2H3V${Math.max(2, layout.height - 2)}H12`}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            pointerEvents="none"
          />
        </g>
      </ControlTooltip>
      <TrackSetControl
        trackSet={trackSet}
        menuOpen={menuOpen}
        showMenu={showMenu}
        toggle={toggle}
        showActions={showActions}
        height={layout.height}
        busy={busy}
        pinned={pinned}
      />
    </Box>
  );
}

function TrackSetControl({
  trackSet,
  menuOpen,
  showMenu,
  toggle,
  showActions,
  height,
  busy,
  pinned,
}: GutterControlProps) {
  const startDrag = useTrackDrag();
  const control = useRef<SVGForeignObjectElement>(null);
  return (
    <ControlTooltip title={trackSet.title} disabled={menuOpen}>
      <foreignObject
        ref={control}
        x={0}
        y={trackSet.visible ? Math.max(0, (height - 24) / 2) : 0}
        width={TRACK_SET_GUTTER_WIDTH}
        height={24}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (trackSet.visible && !busy && !pinned) {
            const element = event.currentTarget;
            startDrag({ kind: "set", id: trackSet.id }, event, () => showActions(element));
          }
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          showMenu(event.currentTarget);
        }}
        style={{ touchAction: trackSet.visible && !busy && !pinned ? "none" : "auto" }}
      >
        <IconButton
          size="small"
          aria-label={
            trackSet.visible
              ? `Actions for track set ${trackSet.title}`
              : `Show track set ${trackSet.title}`
          }
          aria-haspopup={trackSet.visible ? "dialog" : undefined}
          aria-expanded={trackSet.visible ? menuOpen : false}
          onClick={(event) => {
            if (!trackSet.visible) {
              toggle();
            } else if ((event.detail === 0 || busy || pinned) && control.current) {
              showActions(control.current);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
              event.preventDefault();
              event.stopPropagation();
              if (control.current) {
                showMenu(control.current);
              }
            }
          }}
          sx={{ width: "100%", height: "100%", p: 0, borderRadius: 0.5, color: "inherit" }}
        >
          <svg width={16} height={24} viewBox="0 0 16 24" aria-hidden="true">
            {trackSet.visible ? (
              <g fill="currentColor">
                <circle cx={10} cy={6} r={1.25} />
                <circle cx={10} cy={11} r={1.25} />
                <circle cx={10} cy={16} r={1.25} />
              </g>
            ) : (
              <path d="M5 6L11 12L5 18" fill="none" stroke="currentColor" strokeWidth={1.5} />
            )}
          </svg>
        </IconButton>
      </foreignObject>
    </ControlTooltip>
  );
}

function TrackSetQuickActions({
  trackSet,
  anchor,
  onClose,
}: {
  trackSet: TrackSet;
  anchor: SVGElement;
  onClose: () => void;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const { isInteractionBlocked: busy, runTrackMutation } = useTrackMutationGate();
  const [canMoveUp, canMoveDown] = useTrackStore(
    useShallow((state) => {
      const movement = getTrackSetMovement(state, trackSet.id);
      return [!!movement?.canMoveUp, !!movement?.canMoveDown] as const;
    }),
  );
  const move = useTrackStore((state) => state.moveTrackSet);
  const open = useSettingsStore((state) => state.openTrackSetSettings);
  const complete = (direction: "up" | "down") => {
    if (runTrackMutation(() => move(trackSet.id, direction)).ok) {
      onClose();
    }
  };
  const actions: ControlAction[] = [
    {
      label: `Settings for track set ${trackSet.title}`,
      icon: <SettingsIcon width={16} height={16} fill="currentColor" />,
      run: () => {
        const rect = anchor.getBoundingClientRect();
        onClose();
        open(trackSet.id, { x: rect.right, y: rect.top });
      },
    },
    {
      label: `Move track set ${trackSet.title} up`,
      icon: <MoveUpIcon width={16} height={16} />,
      disabled: busy || !canMoveUp,
      run: () => complete("up"),
    },
    {
      label: `Move track set ${trackSet.title} down`,
      icon: <MoveDownIcon width={16} height={16} />,
      disabled: busy || !canMoveDown,
      run: () => complete("down"),
    },
  ];
  return (
    <ControlActionsPopover
      label={`Actions for track set ${trackSet.title}`}
      anchor={anchor}
      onClose={onClose}
      actions={actions}
    />
  );
}

/** Track-set actions with shared mutation and movement rules. */
export function TrackSetActionsMenu({
  trackSet,
  anchor,
  onClose,
}: {
  trackSet: TrackSet;
  anchor: MenuPosition;
  onClose: () => void;
}) {
  const { useTrackStore } = useGenomeBrowser();
  const { isInteractionBlocked: busy, runTrackMutation } = useTrackMutationGate();
  const [pinned, canMoveUp, canMoveDown] = useTrackStore(
    useShallow((state) => {
      const movement = getTrackSetMovement(state, trackSet.id);
      return [
        movement?.pinned ?? false,
        !busy && !!movement?.canMoveUp,
        !busy && !!movement?.canMoveDown,
      ] as const;
    }),
  );
  const update = useTrackStore((state) => state.updateTrackSet);
  const move = useTrackStore((state) => state.moveTrackSet);
  const setPins = useTrackStore((state) => state.setPinnedTrackIds);
  const openSettings = useSettingsStore((state) => state.openTrackSetSettings);
  // Visibility stays available during loading so hiding the set can pause its requests.
  const toggle = () => update(trackSet.id, { visible: !trackSet.visible });
  const complete = (action: () => TrackMutationResult) => {
    if (action().ok) {
      onClose();
    }
  };
  const pinLabel = `${pinned ? "Unpin" : "Pin"} track set ${trackSet.title}`;
  return (
    <Menu
      open
      onClose={onClose}
      anchorReference="anchorPosition"
      anchorPosition={anchor}
      disableScrollLock
      slotProps={{
        list: { dense: true, "aria-label": `Actions for track set ${trackSet.title}` },
        paper: { sx: { minWidth: 210 } },
      }}
    >
      <ListSubheader sx={{ lineHeight: "32px" }}>{trackSet.title}</ListSubheader>
      <MenuItem
        aria-label={`${trackSet.visible ? "Hide" : "Show"} track set ${trackSet.title}`}
        onClick={() => complete(toggle)}
      >
        {trackSet.visible ? "Hide" : "Show"} track set
      </MenuItem>
      <MenuItem
        aria-label={`Move track set ${trackSet.title} up`}
        disabled={!canMoveUp}
        onClick={() => complete(() => runTrackMutation(() => move(trackSet.id, "up")))}
      >
        Move up
      </MenuItem>
      <MenuItem
        aria-label={`Move track set ${trackSet.title} down`}
        disabled={!canMoveDown}
        onClick={() => complete(() => runTrackMutation(() => move(trackSet.id, "down")))}
      >
        Move down
      </MenuItem>
      <MenuItem
        aria-label={pinLabel}
        role="menuitemcheckbox"
        aria-checked={pinned}
        disabled={busy}
        onClick={() =>
          complete(() =>
            runTrackMutation(() =>
              setPins(getToggledTrackPins(useTrackStore.getState(), trackSet.trackIds)),
            ),
          )
        }
      >
        {pinned ? "Unpin" : "Pin"} track set
      </MenuItem>
      <Divider />
      <MenuItem
        aria-label={`Settings for track set ${trackSet.title}`}
        onClick={() => {
          const position = { x: anchor.left, y: anchor.top };
          onClose();
          openSettings(trackSet.id, position);
        }}
      >
        Settings
      </MenuItem>
    </Menu>
  );
}

function handleMenuKey(event: KeyboardEvent<SVGElement>, showMenu: (element: SVGElement) => void) {
  if (
    event.key !== "Enter" &&
    event.key !== " " &&
    event.key !== "ContextMenu" &&
    !(event.shiftKey && event.key === "F10")
  ) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  showMenu(event.currentTarget);
}
