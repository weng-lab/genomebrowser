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

type TrackSetSectionProps = {
  trackSet: TrackSet;
  pinned: boolean;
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
};

/**
 * A track set in Manage tracks: a gray header whose chevron and name collapse or expand it,
 * then its track count, buttons that hide or show it and pin or unpin it, and its actions. While expanded, its
 * tracks follow, inside an outline that holds them together.
 */
export function TrackSetSection({
  trackSet,
  pinned,
  expanded,
  onToggle,
  children,
  onToggleHidden,
  onTogglePinned,
  ...actions
}: TrackSetSectionProps) {
  const theme = useTheme();
  const hidden = !trackSet.visible;
  return (
    <CollapsibleSection
      label={trackSet.title}
      expanded={expanded}
      onToggle={onToggle}
      tint={theme.palette.action.hover}
      outline={theme.palette.divider}
      title={
        <>
          <SectionPill name={trackSet.title} />
          <SectionCount value={trackSet.trackIds.length} />
          {pinned || hidden ? (
            <SectionStatus>
              {[pinned && "Pinned", hidden && "Hidden"].filter(Boolean).join(" · ")}
            </SectionStatus>
          ) : null}
        </>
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
