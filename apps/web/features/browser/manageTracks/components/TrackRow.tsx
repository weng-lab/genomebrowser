"use client";

import ChevronRight from "@mui/icons-material/ChevronRight";
import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import Folder from "@mui/icons-material/Folder";
import FolderOff from "@mui/icons-material/FolderOff";
import PushPin from "@mui/icons-material/PushPin";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
import Settings from "@mui/icons-material/Settings";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import ListItem from "@mui/material/ListItem";
import ListItemButton, { listItemButtonClasses } from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import type { TrackSet } from "@weng-lab/genomebrowser";
import { useState, type Ref } from "react";
import { MenuAction, MenuSurface } from "../../../../shared/ui/ActionMenu";
import { ActionsPopover } from "../../../../shared/ui/ActionsPopover";
import { ColorDot } from "../../../../shared/ui/ColorDot";
import { IconButton } from "../../../../shared/ui/IconButton";
import { moveDirection, moveShortcuts } from "../trackDrop";
import { useTrackDrag } from "./TrackDragArea";

export type TrackRowProps = {
  id: string;
  title: string;
  /** Its color, shown as a dot before its title. */
  color: string | undefined;
  /** Hidden on its own, apart from any set it is in. */
  hidden: boolean;
  /** Pinned, on its own or with its set. */
  pinned: boolean;
  /** What it sorts by, shown under its title while a sort is open, such as "K562, DNase". */
  sortValues?: string;
  /** The set it is in, if any. */
  trackSet: TrackSet | undefined;
  /** The session's unpinned sets, which it can move into. */
  trackSets: readonly TrackSet[];
  onOpenSettings: (trackId: string) => void;
  /** Records its more-actions button, which takes focus when the row mounts again elsewhere. */
  actionsRef?: Ref<HTMLButtonElement>;
  onToggleHidden: (trackId: string, hidden: boolean) => void;
  /** Pins or unpins the track, or its whole set if it is in one. */
  onTogglePinned: () => void;
  onRemove: (trackId: string) => void;
  onMoveToSet: (trackId: string, trackSetId: string) => void;
  onTakeOutOfSet: (trackId: string) => void;
  /** Opens a new set around the track, returning focus to `opener` when it closes. */
  onNewSet: (trackId: string, opener: HTMLElement | null) => void;
  /** Moves the track one place up (`-1`) or down (`1`) from the keyboard. */
  onStep: (trackId: string, direction: -1 | 1) => void;
};

/**
 * A track in Manage tracks: its color and title, and whether it is pinned or hidden. Clicking
 * it opens its settings. Its buttons hide or show it and pin or unpin it, with its set if it is
 * in one; its menu moves it into or out of a set and removes it from the session. Dragging it,
 * or Alt+Shift+ArrowUp or ArrowDown on it, moves it, unless it is pinned.
 */
export function TrackRow(props: TrackRowProps) {
  const {
    id,
    title,
    color,
    hidden,
    pinned,
    sortValues,
    trackSet,
    onOpenSettings,
    onToggleHidden,
    onStep,
  } = props;
  const drag = useTrackDrag({ kind: "track", id }, pinned);
  // A set's header says when the set is pinned, so its tracks don't repeat it.
  const status = [pinned && !trackSet && "Pinned", hidden && "Hidden", sortValues]
    .filter(Boolean)
    .join(" · ");
  const pinTarget = trackSet ? `${title} with its track set` : title;
  return (
    <ListItem
      disablePadding
      secondaryAction={
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <IconButton
            size="small"
            label={`${hidden ? "Show" : "Hide"} ${title}`}
            tone="primary"
            onClick={() => onToggleHidden(id, !hidden)}
          >
            {hidden ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
          </IconButton>
          <IconButton
            size="small"
            label={`${pinned ? "Unpin" : "Pin"} ${pinTarget}`}
            tone="primary"
            onClick={props.onTogglePinned}
          >
            {pinned ? <PushPin fontSize="small" /> : <PushPinOutlined fontSize="small" />}
          </IconButton>
          <TrackActions {...props} />
        </Box>
      }
      sx={{
        opacity: drag.isDragging ? 0.4 : 1,
        "& .MuiListItemSecondaryAction-root": { right: 4 },
        // Here, not on the button, to outrank the 48px ListItem gives a button beside an action.
        [`& > .${listItemButtonClasses.root}`]: { pr: actionsWidth },
      }}
    >
      <ListItemButton
        {...drag.listeners}
        ref={drag.ref}
        data-drag-track={id}
        aria-keyshortcuts={drag.movable ? moveShortcuts : undefined}
        onClick={() => onOpenSettings(id)}
        onKeyDown={(event) => {
          const direction = moveDirection(event);
          if (direction === undefined) return;
          event.preventDefault();
          onStep(id, direction);
        }}
        sx={rowSx}
      >
        {color ? <ColorDot color={color} size={10} faded={hidden} sx={{ mr: 1.5 }} /> : null}
        <ListItemText
          primary={title}
          secondary={status || undefined}
          slotProps={{
            primary: { noWrap: true, sx: { opacity: hidden ? 0.6 : 1 } },
            // Wraps, so a long sort value shows the part that sets the order, often its end.
            secondary: { variant: "caption", display: "block", sx: { overflowWrap: "anywhere" } },
          }}
          sx={{ my: 0 }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/**
 * A track's more-actions button and menu: its settings, moving it between sets, and removing it
 * from the session.
 */
function TrackActions({
  id,
  title,
  pinned,
  trackSet,
  trackSets,
  onOpenSettings,
  onMoveToSet,
  onTakeOutOfSet,
  onNewSet,
  onRemove,
  actionsRef,
}: TrackRowProps) {
  const label = `Actions for track ${title}`;
  return (
    <ActionsPopover label={label} buttonRef={actionsRef}>
      {(close, opener) => (
        <TrackMenu
          label={label}
          close={close}
          others={trackSets.filter((other) => other !== trackSet)}
          // A pinned track, or one in a pinned set, stays where it is until unpinned. A set that
          // keeps its tracks lets none leave, and one that keeps them out lets none in.
          locked={pinned || trackSet?.allowTrackTransfer === false}
          inSet={trackSet !== undefined}
          onOpenSettings={() => onOpenSettings(id)}
          onMoveToSet={(trackSetId) => onMoveToSet(id, trackSetId)}
          onTakeOutOfSet={() => onTakeOutOfSet(id)}
          onNewSet={() => onNewSet(id, opener)}
          onRemove={() => onRemove(id)}
        />
      )}
    </ActionsPopover>
  );
}

function TrackMenu({
  label,
  close,
  others,
  locked,
  inSet,
  onOpenSettings,
  onMoveToSet,
  onTakeOutOfSet,
  onNewSet,
  onRemove,
}: {
  label: string;
  close: () => void;
  others: readonly TrackSet[];
  locked: boolean;
  inSet: boolean;
  onOpenSettings: () => void;
  onMoveToSet: (trackSetId: string) => void;
  onTakeOutOfSet: () => void;
  onNewSet: () => void;
  onRemove: () => void;
}) {
  const [setsMenu, setSetsMenu] = useState<HTMLElement | null>(null);
  const act = (action: () => void) => () => {
    close();
    action();
  };
  const open = others.filter(({ allowTrackTransfer }) => allowTrackTransfer !== false);
  return (
    <>
      <MenuList dense aria-label={label} autoFocusItem>
        <MenuItem onClick={act(onOpenSettings)}>
          <ListItemIcon>
            <Settings fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Settings" />
        </MenuItem>
        <Divider />
        <MenuItem
          disabled={locked || open.length === 0}
          aria-haspopup="menu"
          aria-expanded={setsMenu ? "true" : undefined}
          onClick={(event) => setSetsMenu(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") setSetsMenu(event.currentTarget);
          }}
        >
          <ListItemIcon>
            <Folder fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Move to set" />
          <ChevronRight fontSize="small" sx={{ color: "text.secondary", mr: -0.5 }} />
        </MenuItem>
        {inSet ? (
          <MenuItem disabled={locked} onClick={act(onTakeOutOfSet)}>
            <ListItemIcon>
              <FolderOff fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Take out of set" />
          </MenuItem>
        ) : (
          <MenuItem onClick={act(onNewSet)}>
            <ListItemIcon>
              <CreateNewFolder fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="New set with this track" />
          </MenuItem>
        )}
        <Divider />
        <MenuItem onClick={act(onRemove)} sx={{ color: "error.main" }}>
          <ListItemText primary="Remove from session" />
        </MenuItem>
      </MenuList>
      <MenuSurface
        anchor={setsMenu}
        open={setsMenu !== null}
        onClose={() => setSetsMenu(null)}
        placement="side"
        label="Move to set"
        minWidth={220}
        onKeyDown={(event) => {
          // ArrowLeft goes back to the item that opened the sets.
          if (event.key === "ArrowLeft") setSetsMenu(null);
        }}
      >
        {open.map((trackSet) => (
          <MenuAction
            key={trackSet.id}
            label={trackSet.title}
            onClick={act(() => onMoveToSet(trackSet.id))}
          />
        ))}
      </MenuSurface>
    </>
  );
}

/** A plain row. */
const rowSx = { alignItems: "center", py: 0.75, pl: 1.5, borderRadius: 1.5 } as const;

/** Room at a row's end for its three small buttons (30px each) and their 4px inset, with a gap. */
const actionsWidth = 13;
