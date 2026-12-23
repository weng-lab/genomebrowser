"use client";

import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import {
  createContext,
  use,
  useCallback,
  useId,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { MoreActionsButton } from "./MoreActionsButton";
import { useDismissOverlay, useOverlayDismissed } from "./OverlayDismissalBoundary";
import { tokens } from "./tokens";

const CloseMenu = createContext<(() => void) | undefined>(undefined);

export type ActionMenuProps = {
  /** Names the trigger button and the menu, such as "Actions for session Alpha". */
  label: string;
  disabled?: boolean;
  /** Set when the button sits at the end of a list row, so it lines up with the row's edge. */
  edge?: "end";
  /** Optional hook attributes on the trigger button, such as `data-session-actions`. */
  dataAttributes?: Record<`data-${string}`, string>;
  /**
   * Custom trigger button renderer when not using the standard ⋮ `MoreActionsButton`
   * (for example, the sidebar's Account avatar button).
   */
  trigger?: (props: {
    open: boolean;
    controls: string | undefined;
    onClick: (event: MouseEvent<HTMLElement>) => void;
  }) => ReactNode;
  /** The menu's items: `MenuAction`s, and dividers or subheaders between them. */
  children: ReactNode;
};

/**
 * A more-actions (⋮) button (or custom trigger) and the rounded menu it opens. Choosing a
 * `MenuAction` closes the menu first. For a menu that also holds fields (name, color), use
 * `ActionsPopover`. For a menu whose anchor is controlled externally (such as a grid row or
 * submenu), use `MenuSurface`.
 */
export function ActionMenu({
  label,
  disabled = false,
  edge,
  dataAttributes,
  trigger,
  children,
}: ActionMenuProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const dismissed = useOverlayDismissed();
  if (dismissed && anchor !== null) setAnchor(null);
  const menuId = useId();
  // Stable, so opening and closing the menu does not re-render every action through context.
  const close = useCallback(() => setAnchor(null), []);
  const open = anchor !== null && !dismissed;
  const openFrom = (event: MouseEvent<HTMLElement>) => {
    if (!dismissed) setAnchor(event.currentTarget);
  };

  return (
    <>
      {trigger ? (
        trigger({
          open,
          controls: open ? menuId : undefined,
          onClick: openFrom,
        })
      ) : (
        <MoreActionsButton
          label={label}
          popup="menu"
          controls={open ? menuId : undefined}
          disabled={disabled}
          edge={edge}
          dataAttributes={dataAttributes}
          onClick={openFrom}
        />
      )}
      <MenuSurface id={menuId} anchor={anchor} open={open} onClose={close} label={label}>
        {children}
      </MenuSurface>
    </>
  );
}

export type MenuSurfaceProps = {
  id?: string;
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  /** Accessible name for the menu list. */
  label?: string;
  /** `below` (default) opens under the anchor; `side` opens to its right for submenus. */
  placement?: "below" | "side";
  minWidth?: number;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
};

/**
 * A controlled rounded menu surface (`tokens.radius.overlay`) that provides close context to
 * `MenuAction` children. Use this for submenus or data-grid row menus whose anchor lives in
 * parent state; prefer `ActionMenu` when the trigger and menu belong together.
 */
export function MenuSurface({
  id,
  anchor,
  open,
  onClose,
  label,
  placement = "below",
  minWidth = 200,
  onKeyDown,
  children,
}: MenuSurfaceProps) {
  const dismissed = useDismissOverlay(open, onClose);
  return (
    // Outside the menu, whose MenuList looks for its first focusable item among direct children.
    <CloseMenu value={onClose}>
      <Menu
        id={id}
        anchorEl={anchor}
        open={open && !dismissed}
        onClose={onClose}
        disableRestoreFocus={dismissed}
        {...(onKeyDown ? { onKeyDown } : {})}
        anchorOrigin={
          placement === "side"
            ? { vertical: "top", horizontal: "right" }
            : { vertical: "bottom", horizontal: "left" }
        }
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          list: { dense: true, ...(label ? { "aria-label": label } : {}) },
          paper: { inert: dismissed, sx: { minWidth, borderRadius: tokens.radius.overlay } },
        }}
      >
        {children}
      </Menu>
    </CloseMenu>
  );
}

export type MenuActionProps = {
  /** Optional leading icon. */
  icon?: ReactNode;
  /** Optional trailing icon (such as a chevron for a submenu trigger). */
  endIcon?: ReactNode;
  label: string;
  /** A second line under the label, such as what sets an item apart from others of its name. */
  description?: string;
  /**
   * What screen readers say instead of `label` and `description`, for an item told apart by its
   * icon or by the heading above it. Start it with `label`.
   */
  accessibleLabel?: string;
  /** `danger` colors the action red for destructive actions. */
  tone?: "default" | "danger";
  disabled?: boolean;
  /** Keeps the menu open on click (for items that open a submenu). */
  keepOpen?: boolean;
  /** Forwarded from MUI MenuList when it focuses the active item on open. */
  autoFocus?: boolean;
  onClick: (event: MouseEvent<HTMLLIElement>) => void;
};

/**
 * An action item inside `ActionMenu` or `MenuSurface`. Choosing it closes the menu first
 * (unless `keepOpen` is set) and runs `onClick`. Forwards `autoFocus` so keyboard opening
 * lands focus on the first enabled item.
 */
export function MenuAction({
  icon,
  endIcon,
  label,
  description,
  accessibleLabel,
  tone = "default",
  disabled = false,
  keepOpen = false,
  autoFocus,
  onClick,
}: MenuActionProps) {
  const close = use(CloseMenu);
  const dismissed = useOverlayDismissed();
  const danger = tone === "danger";
  return (
    <MenuItem
      // oxlint-disable-next-line jsx-a11y/no-autofocus -- Forwarded by MUI MenuList to focus the first item when a menu opens.
      autoFocus={autoFocus}
      aria-label={accessibleLabel}
      disabled={disabled}
      onClick={(event) => {
        if (dismissed) return;
        if (!keepOpen) close?.();
        onClick(event);
      }}
      sx={danger ? { color: "error.main" } : undefined}
    >
      {icon && <ListItemIcon sx={danger ? { color: "inherit" } : undefined}>{icon}</ListItemIcon>}
      <ListItemText
        primary={label}
        secondary={description}
        slotProps={{ primary: { noWrap: true } }}
      />
      {endIcon}
    </MenuItem>
  );
}
