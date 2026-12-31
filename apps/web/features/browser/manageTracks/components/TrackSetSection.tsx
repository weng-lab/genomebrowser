"use client";

import FolderOff from "@mui/icons-material/FolderOff";
import PushPin from "@mui/icons-material/PushPin";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
import Settings from "@mui/icons-material/Settings";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import { useTheme } from "@mui/material/styles";
import type { TrackSet } from "@weng-lab/genomebrowser";
import { useState, type ReactNode } from "react";
import { ActionsPopover } from "../../../../shared/ui/ActionsPopover";
import {
  CollapsibleSection,
  SectionCount,
  SectionPill,
} from "../../../../shared/ui/CollapsibleSection";
import { ConfirmDialog } from "../../../../shared/ui/ConfirmDialog";
import { IconButton } from "../../../../shared/ui/IconButton";
import { NameAndColor } from "../../../../shared/ui/NameAndColor";
import { moveDirection, moveShortcuts } from "../trackDrop";
import { useTrackDrag } from "./TrackDragArea";

type TrackSetSectionProps = {
  trackSet: TrackSet;
  pinned: boolean;
  /**
   * What it sorts by, shown under its name while a sort is open: its first track's values and
   * that track's title.
   */
  sortValues?: string;
  expanded: boolean;
  onToggle: () => void;
  /** Its tracks' rows, shown while it is expanded. */
  children: ReactNode;
  onRename: (title: string) => void;
  onToggleHidden: (hidden: boolean) => void;
  /** Pins or unpins every track in the set. */
  onTogglePinned: () => void;
  onOpenSettings: () => void;
  onUngroup: () => void;
  /** Removes the set and every track in it from the session. */
  onRemove: () => void;
  /** Moves the set one place up (`-1`) or down (`1`) from the keyboard. */
  onStep: (direction: -1 | 1) => void;
};

/**
 * A track set in Manage tracks: a gray header whose chevron and name collapse or expand it,
 * then its track count, buttons that hide or show it and pin or unpin it, and its actions. While expanded, its
 * tracks follow, inside an outline that holds them together. Dragging the header, or
 * Alt+Shift+ArrowUp or ArrowDown on it, moves the set with its tracks, unless it is pinned.
 */
export function TrackSetSection({
  trackSet,
  pinned,
  expanded,
  onToggle,
  children,
  sortValues,
  onToggleHidden,
  onTogglePinned,
  onStep,
  ...actions
}: TrackSetSectionProps) {
  const theme = useTheme();
  const hidden = !trackSet.visible;
  const drag = useTrackDrag({ kind: "set", id: trackSet.id }, pinned);
  return (
    <CollapsibleSection
      label={trackSet.title}
      toggleProps={{
        ...drag.listeners,
        ref: drag.ref,
        "data-drag-set": trackSet.id,
        "aria-keyshortcuts": drag.movable ? moveShortcuts : undefined,
        onKeyDown: (event) => {
          const direction = moveDirection(event);
          if (direction === undefined) return;
          event.preventDefault();
          onStep(direction);
        },
      }}
      sx={{ opacity: drag.isDragging ? 0.4 : 1 }}
      expanded={expanded}
      onToggle={onToggle}
      tint={theme.palette.action.hover}
      outline={theme.palette.divider}
      title={
        <SectionTitle sortValues={sortValues}>
          <SectionPill name={trackSet.title} />
          <SectionCount value={trackSet.trackIds.length} />
          {pinned || hidden ? (
            <SectionStatus>
              {[pinned && "Pinned", hidden && "Hidden"].filter(Boolean).join(" · ")}
            </SectionStatus>
          ) : null}
        </SectionTitle>
      }
      actions={
        <>
          <IconButton
            size="small"
            label={`${hidden ? "Show" : "Hide"} track set ${trackSet.title}`}
            tone="primary"
            onClick={() => onToggleHidden(!hidden)}
          >
            {hidden ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
          </IconButton>
          <IconButton
            size="small"
            label={`${pinned ? "Unpin" : "Pin"} track set ${trackSet.title}`}
            tone="primary"
            onClick={onTogglePinned}
          >
            {pinned ? <PushPin fontSize="small" /> : <PushPinOutlined fontSize="small" />}
          </IconButton>
          <TrackSetActions trackSet={trackSet} {...actions} />
        </>
      }
    >
      {children}
    </CollapsibleSection>
  );
}

/**
 * The set's name, count, and status in a row, with what it sorts by, if anything, on a line
 * under them. Spans, inside the header's button.
 */
function SectionTitle({ sortValues, children }: { sortValues?: string; children: ReactNode }) {
  const row = (
    <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
      {children}
    </Box>
  );
  if (!sortValues) return row;
  return (
    <Box
      component="span"
      sx={{ display: "flex", flexDirection: "column", gap: 0.5, minWidth: 0, py: 0.75 }}
    >
      {row}
      <Box
        component="span"
        sx={{
          typography: "caption",
          color: "text.secondary",
          textAlign: "start",
          // Wraps, so a long value and the track it comes from both show.
          overflowWrap: "anywhere",
        }}
      >
        {sortValues}
      </Box>
    </Box>
  );
}

/** Whether a set is pinned or hidden, after its count. A span, inside the header's button. */
function SectionStatus({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{ flexShrink: 0, typography: "caption", color: "text.secondary", whiteSpace: "nowrap" }}
    >
      {children}
    </Box>
  );
}

/**
 * A set's more-actions button and menu: its name, which applies as it changes, then its
 * settings, ungrouping it, and removing it with its tracks.
 */
function TrackSetActions({
  trackSet,
  onRename,
  onOpenSettings,
  onUngroup,
  onRemove,
}: Pick<
  TrackSetSectionProps,
  "trackSet" | "onRename" | "onOpenSettings" | "onUngroup" | "onRemove"
>) {
  const [removing, setRemoving] = useState(false);
  const label = `Actions for track set ${trackSet.title}`;
  return (
    <>
      <ActionsPopover label={label}>
        {(close) => {
          const act = (action: () => void) => () => {
            close();
            action();
          };
          return (
            <>
              <NameAndColor
                nameLabel="Track set name"
                initialName={trackSet.title}
                onRename={onRename}
                onDone={close}
              />
              <MenuList dense aria-label={label} sx={{ pt: 0 }}>
                <MenuItem onClick={act(onOpenSettings)}>
                  <ListItemIcon>
                    <Settings fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Settings" />
                </MenuItem>
                <Divider />
                <MenuItem onClick={act(onUngroup)}>
                  <ListItemIcon>
                    <FolderOff fontSize="small" />
                  </ListItemIcon>
                  <ListItemText primary="Ungroup" />
                </MenuItem>
                <MenuItem onClick={act(() => setRemoving(true))} sx={{ color: "error.main" }}>
                  <ListItemText primary="Remove set and its tracks" />
                </MenuItem>
              </MenuList>
            </>
          );
        }}
      </ActionsPopover>
      <ConfirmDialog
        open={removing}
        title={`Remove “${trackSet.title}”?`}
        text={`The set and its ${trackSet.trackIds.length} tracks will be removed from this session. To keep the tracks, ungroup it instead.`}
        confirmLabel="Remove set and tracks"
        tone="danger"
        onConfirm={onRemove}
        onClose={() => setRemoving(false)}
      />
    </>
  );
}
