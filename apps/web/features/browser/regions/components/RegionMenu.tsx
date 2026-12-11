"use client";

import ChevronRight from "@mui/icons-material/ChevronRight";
import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import EditNote from "@mui/icons-material/EditNote";
import Folder from "@mui/icons-material/Folder";
import FolderOff from "@mui/icons-material/FolderOff";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import type { BrowserStoreInstance, Highlight } from "@weng-lab/genomebrowser";
import { useState } from "react";
import type { Ref } from "react";
import { MenuAction, MenuSurface } from "../../../../shared/ui/ActionMenu";
import { ActionsPopover } from "../../../../shared/ui/ActionsPopover";
import { swatchColors } from "../../../../shared/ui/color";
import { ColorDot } from "../../../../shared/ui/ColorDot";
import { NameAndColor } from "../../../../shared/ui/NameAndColor";
import type { RegionGroupStoreInstance } from "../regionGroups";
import {
  moveRegion,
  regionName,
  regionOf,
  renameRegion,
  setRegionColor,
  setRegionsHidden,
} from "../regions";
import { isSearchOpen, RegionSearchFields, useRegionSearch } from "./RegionSearchFields";

type RegionMenuProps = {
  highlight: Highlight;
  browserStore: BrowserStoreInstance;
  regionGroupStore: RegionGroupStoreInstance;
  /** Opens a new group around the region, returning focus to `opener` when it closes. */
  onAddToNewGroup: (regionId: string, opener: HTMLElement) => void;
  /**
   * Called as the region moves into or out of a group, whose row mounts again in its new
   * place, so focus can follow it there.
   */
  onMove: (regionId: string) => void;
  /** Called as the region is deleted, so focus can go to another row. */
  onDelete: (regionId: string) => void;
};

/** A region's more-actions button, which opens its menu. */
export function RegionActions({
  buttonRef,
  ...props
}: RegionMenuProps & { buttonRef?: Ref<HTMLButtonElement> }) {
  return (
    <ActionsPopover
      label={`Actions for region ${regionName(props.highlight)}`}
      buttonRef={buttonRef}
    >
      {(close, opener) => <RegionMenu {...props} opener={opener} onClose={close} />}
    </ActionsPopover>
  );
}

/**
 * The region's menu: its name and color, which apply as they change, then editing its
 * coordinates, hiding it, moving it between groups, and deleting it. Choosing the dotted
 * color hides it as well.
 */
function RegionMenu({
  highlight,
  browserStore,
  regionGroupStore,
  onAddToNewGroup,
  onMove,
  onDelete,
  opener,
  onClose,
}: RegionMenuProps & { opener: HTMLElement | null; onClose: () => void }) {
  const useBrowserStore = browserStore;
  const useRegionGroupStore = regionGroupStore;
  const shownChromosome = useBrowserStore((state) => state.region.chromosome);
  const assembly = useBrowserStore((state) => state.assembly);
  const groups = useRegionGroupStore((state) => state.groups);
  const current = groups.find((group) => group.regionIds.includes(highlight.id));
  const [groupMenu, setGroupMenu] = useState<HTMLElement | null>(null);
  // Editing moves the region, which keeps its name, so only coordinates are read.
  const coordinates = useRegionSearch(assembly, { genes: false });
  const hidden = highlight.hidden === true;
  const act = (action: () => void) => () => {
    onClose();
    action();
  };
  const move = (action: () => void) =>
    act(() => {
      onMove(highlight.id);
      action();
    });

  if (isSearchOpen(coordinates)) {
    return (
      <Box
        component="form"
        aria-label="Edit coordinates"
        onSubmit={(event) => {
          event.preventDefault();
          const found = coordinates.read();
          if (!found) {
            return;
          }
          const result = moveRegion(browserStore, highlight.id, found.region);
          if (result.ok) {
            onClose();
          } else {
            coordinates.fail(result.error);
          }
        }}
      >
        <RegionSearchFields search={coordinates} onCancel={coordinates.close} framed={false} />
      </Box>
    );
  }

  return (
    <>
      <NameAndColor
        nameLabel="Region name"
        initialName={regionName(highlight)}
        onRename={(name) => renameRegion(browserStore, highlight.id, name)}
        onDone={onClose}
        color={{
          label: "Region color",
          colors: swatchColors,
          value: hidden ? null : highlight.color,
          onChange: (color) => setRegionColor(browserStore, highlight.id, color),
          allowNone: true,
          noneLabel: "Hidden",
        }}
      />
      <Divider />
      <MenuList dense aria-label={`Actions for region ${regionName(highlight)}`}>
        <MenuItem onClick={() => coordinates.open(regionOf(highlight, shownChromosome))}>
          <ListItemIcon>
            <EditNote fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Edit coordinates" />
        </MenuItem>
        <MenuItem onClick={act(() => setRegionsHidden(browserStore, [highlight.id], !hidden))}>
          <ListItemIcon>
            {hidden ? <Visibility fontSize="small" /> : <VisibilityOff fontSize="small" />}
          </ListItemIcon>
          <ListItemText primary={hidden ? "Show on tracks" : "Hide on tracks"} />
        </MenuItem>
        <Divider />
        <MenuItem
          aria-haspopup="menu"
          aria-expanded={groupMenu ? "true" : undefined}
          onClick={(event) => setGroupMenu(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") {
              setGroupMenu(event.currentTarget);
            }
          }}
        >
          <ListItemIcon>
            <Folder fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Move to group" />
          <ChevronRight fontSize="small" sx={{ color: "text.secondary", mr: -0.5 }} />
        </MenuItem>
        {current ? (
          <MenuItem onClick={move(() => regionGroupStore.getState().removeFromGroup(highlight.id))}>
            <ListItemIcon>
              <FolderOff fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Remove from group" />
          </MenuItem>
        ) : null}
        <Divider />
        <MenuItem
          onClick={act(() => {
            onDelete(highlight.id);
            browserStore.getState().removeHighlight(highlight.id);
          })}
          sx={{ color: "error.main" }}
        >
          <ListItemText primary="Delete" />
        </MenuItem>
      </MenuList>
      <MenuSurface
        anchor={groupMenu}
        open={groupMenu !== null}
        onClose={() => setGroupMenu(null)}
        placement="side"
        label="Move to group"
        minWidth={220}
        onKeyDown={(event) => {
          // ArrowLeft goes back to the item that opened the groups.
          if (event.key === "ArrowLeft") {
            setGroupMenu(null);
          }
        }}
      >
        {groups
          .filter((group) => group !== current)
          .map((group) => (
            <MenuAction
              key={group.id}
              icon={<ColorDot color={group.color} size={12} sx={{ ml: 0.25 }} />}
              label={group.name}
              onClick={move(() => regionGroupStore.getState().addToGroup(highlight.id, group.id))}
            />
          ))}
        {groups.some((group) => group !== current) ? <Divider /> : null}
        <MenuAction
          icon={<CreateNewFolder fontSize="small" />}
          label="Move to new group"
          onClick={act(() => opener && onAddToNewGroup(highlight.id, opener))}
        />
      </MenuSurface>
    </>
  );
}
