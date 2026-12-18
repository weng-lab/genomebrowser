"use client";

import ChevronRight from "@mui/icons-material/ChevronRight";
import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import Folder from "@mui/icons-material/Folder";
import FolderOff from "@mui/icons-material/FolderOff";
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
import { useState } from "react";
import { MenuAction, MenuSurface } from "../../../../shared/ui/ActionMenu";
import { ActionsPopover } from "../../../../shared/ui/ActionsPopover";
import { ColorDot } from "../../../../shared/ui/ColorDot";
import { IconButton } from "../../../../shared/ui/IconButton";

export type TrackRowProps = {
  id: string;
  title: string;
  /** Its color, shown as a dot before its title. */
  color: string | undefined;
  /** Hidden on its own, apart from any set it is in. */
  hidden: boolean;
  pinned: boolean;
  /** The set it is in, if any. */
  trackSet: TrackSet | undefined;
  /** Every set in the session, which it can move into. */
  trackSets: readonly TrackSet[];
  onOpenSettings: (trackId: string) => void;
  onToggleHidden: (trackId: string, hidden: boolean) => void;
  onRemove: (trackId: string) => void;
  onMoveToSet: (trackId: string, trackSetId: string) => void;
  onTakeOutOfSet: (trackId: string) => void;
  /** Opens a new set around the track, returning focus to `opener` when it closes. */
  onNewSet: (trackId: string, opener: HTMLElement | null) => void;
};

/**
 * A track in Manage tracks: its color and title, and whether it is pinned or hidden. Clicking it opens its
 * settings. Its buttons hide or show it and remove it from the session; its menu moves it into
 * or out of a set.
 */
export function TrackRow(props: TrackRowProps) {
  const { id, title, color, hidden, pinned, onOpenSettings, onToggleHidden, onRemove } = props;
  const status = [pinned && "Pinned", hidden && "Hidden"].filter(Boolean).join(" · ");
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
            label={`Remove ${title} from the session`}
            tone="danger"
            onClick={() => onRemove(id)}
          >
            <DeleteOutline fontSize="small" />
          </IconButton>
          <TrackActions {...props} />
        </Box>
      }
      sx={{
        "& .MuiListItemSecondaryAction-root": { right: 4 },
        // Here, not on the button, to outrank the 48px ListItem gives a button beside an action.
        [`& > .${listItemButtonClasses.root}`]: { pr: actionsWidth },
      }}
    >
      <ListItemButton onClick={() => onOpenSettings(id)} sx={rowSx}>
        {color ? <ColorDot color={color} size={10} faded={hidden} sx={{ mr: 1.5 }} /> : null}
        <ListItemText
          primary={title}
          secondary={status || undefined}
          slotProps={{
            primary: { noWrap: true, sx: { opacity: hidden ? 0.6 : 1 } },
            secondary: { noWrap: true, variant: "caption", display: "block" },
          }}
          sx={{ my: 0 }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/** A track's more-actions button and menu: its settings, and moving it between sets. */
function TrackActions({
  id,
  title,
  trackSet,
  trackSets,
  onOpenSettings,
  onMoveToSet,
  onTakeOutOfSet,
  onNewSet,
}: TrackRowProps) {
  const label = `Actions for track ${title}`;
  return (
    <ActionsPopover label={label}>
      {(close, opener) => (
        <TrackMenu
          label={label}
          close={close}
          others={trackSets.filter((other) => other !== trackSet)}
          // A set that keeps its tracks lets none leave, and one that keeps them out lets none in.
          locked={trackSet?.allowTrackTransfer === false}
          inSet={trackSet !== undefined}
          onOpenSettings={() => onOpenSettings(id)}
          onMoveToSet={(trackSetId) => onMoveToSet(id, trackSetId)}
          onTakeOutOfSet={() => onTakeOutOfSet(id)}
          onNewSet={() => onNewSet(id, opener)}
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
