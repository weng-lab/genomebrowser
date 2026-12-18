"use client";

import Palette from "@mui/icons-material/Palette";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import ListItem from "@mui/material/ListItem";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import Divider from "@mui/material/Divider";
import { alpha, useTheme } from "@mui/material/styles";
import type { BrowserStoreInstance } from "@weng-lab/genomebrowser";
import { useState, type ReactNode } from "react";
import type { RegionGroup } from "../regionGroupSchema";
import type { RegionGroupStoreInstance } from "../regionGroups";
import { setRegionsColor, setRegionsHidden } from "../regions";
import { ActionsPopover } from "../../../../shared/ui/ActionsPopover";
import {
  CollapsibleSection,
  SectionCount,
  SectionPill,
} from "../../../../shared/ui/CollapsibleSection";
import { swatchColors } from "../../../../shared/ui/color";
import { ConfirmDialog } from "../../../../shared/ui/ConfirmDialog";
import { IconButton } from "../../../../shared/ui/IconButton";
import { NameAndColor } from "../../../../shared/ui/NameAndColor";

type RegionGroupSectionProps = {
  group: RegionGroup;
  browserStore: BrowserStoreInstance;
  regionGroupStore: RegionGroupStoreInstance;
  /** The members' rows, shown while the group is expanded. */
  children: ReactNode;
  /** Called as the group is ungrouped, so focus can go to its regions. */
  onUngroup: () => void;
  /** Called as the group and its regions are deleted, so focus can go to another row. */
  onDelete: () => void;
};

/**
 * A region group: a row tinted with the group's color, or gray without one, whose chevron
 * and name collapse or expand it, then its region count, a button that hides or shows its
 * highlights, and its actions. While expanded, its members follow. An outline in the color,
 * or gray, goes around the header and them, holding the group together.
 */
export function RegionGroupSection({
  group,
  browserStore,
  regionGroupStore,
  children,
  onUngroup,
  onDelete,
}: RegionGroupSectionProps) {
  const theme = useTheme();
  const { collapsed, color } = group;
  const count = group.regionIds.length;

  return (
    <CollapsibleSection
      label={group.name}
      expanded={!collapsed}
      onToggle={() => regionGroupStore.getState().setCollapsed(group.id, !collapsed)}
      tint={color ? alpha(color, 0.14) : theme.palette.action.hover}
      // Around the header and its regions, to show which are its own.
      outline={color ? alpha(color, 0.5) : theme.palette.divider}
      title={
        <>
          <SectionPill name={group.name} color={color} />
          <SectionCount value={count} />
        </>
      }
      actions={
        <>
          <GroupVisibilityButton group={group} browserStore={browserStore} />
          <GroupActions
            group={group}
            browserStore={browserStore}
            regionGroupStore={regionGroupStore}
            onUngroup={onUngroup}
            onDelete={onDelete}
          />
        </>
      }
    >
      {count === 0 ? (
        <ListItem sx={{ px: 1.5, py: 0.75, typography: "body2", color: "text.secondary" }}>
          No regions in this group
        </ListItem>
      ) : (
        children
      )}
    </CollapsibleSection>
  );
}

/** Hides or shows every highlight in a group. They count as hidden once all of them are. */
function GroupVisibilityButton({
  group,
  browserStore,
}: {
  group: RegionGroup;
  browserStore: BrowserStoreInstance;
}) {
  const useBrowserStore = browserStore;
  const members = new Set(group.regionIds);
  const hidden = useBrowserStore(
    (state) =>
      members.size > 0 &&
      state.highlights.every((highlight) => !members.has(highlight.id) || highlight.hidden),
  );
  const label = `${hidden ? "Show" : "Hide"} highlights in ${group.name}`;
  return (
    <IconButton
      size="small"
      label={label}
      tone="primary"
      disabled={members.size === 0}
      onClick={() => setRegionsHidden(browserStore, group.regionIds, !hidden)}
    >
      {hidden ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
    </IconButton>
  );
}

/**
 * A group's more-actions button and menu: its name and color, which apply as they change,
 * then giving its regions its color, ungrouping it, and deleting it with its regions.
 */
function GroupActions({
  group,
  browserStore,
  regionGroupStore,
  onUngroup,
  onDelete,
}: Omit<RegionGroupSectionProps, "children">) {
  const [deleting, setDeleting] = useState(false);
  const { editGroup, ungroup, deleteGroup } = regionGroupStore.getState();
  // From the store, so an edit keeps the other field's latest value.
  const edit = (change: Partial<Pick<RegionGroup, "name" | "color">>) => {
    const latest = regionGroupStore.getState().groups.find(({ id }) => id === group.id) ?? group;
    editGroup(group.id, { name: latest.name, color: latest.color, ...change });
  };
  const { color } = group;

  return (
    <>
      <ActionsPopover label={`Actions for group ${group.name}`}>
        {(close) => (
          <>
            <NameAndColor
              nameLabel="Group name"
              initialName={group.name}
              onRename={(name) => edit({ name })}
              onDone={close}
              color={{
                label: "Group color",
                colors: swatchColors,
                value: color,
                onChange: (next) => edit({ color: next }),
                allowNone: true,
              }}
            />
            <MenuList dense aria-label={`Actions for group ${group.name}`} sx={{ pt: 0 }}>
              <MenuItem
                // Without a color, or regions to take it, there is nothing to apply.
                disabled={color === null || group.regionIds.length === 0}
                onClick={() => {
                  close();
                  if (color) setRegionsColor(browserStore, group.regionIds, color);
                }}
              >
                <ListItemIcon>
                  <Palette fontSize="small" />
                </ListItemIcon>
                <ListItemText primary="Apply color to all regions" />
              </MenuItem>
              <Divider />
              <MenuItem
                onClick={() => {
                  close();
                  onUngroup();
                  ungroup(group.id);
                }}
              >
                <ListItemText primary="Ungroup" />
              </MenuItem>
              <MenuItem
                onClick={() => {
                  close();
                  setDeleting(true);
                }}
                sx={{ color: "error.main" }}
              >
                <ListItemText primary="Delete group and regions" />
              </MenuItem>
            </MenuList>
          </>
        )}
      </ActionsPopover>
      <ConfirmDialog
        open={deleting}
        title={`Delete “${group.name}”?`}
        text="The group and every region in it, with their highlights, will be removed from this session. To keep the regions, ungroup it instead."
        confirmLabel="Delete group and regions"
        tone="danger"
        onConfirm={() => {
          onDelete();
          deleteGroup(group.id);
        }}
        onClose={() => setDeleting(false)}
      />
    </>
  );
}
