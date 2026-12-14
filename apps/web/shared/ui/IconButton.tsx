"use client";

import MuiIconButton from "@mui/material/IconButton";
import type { IconButtonProps as MuiIconButtonProps } from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import type { TooltipProps } from "@mui/material/Tooltip";
import type { ElementType } from "react";
import { onPrimaryIconButtonSx } from "./theme";
import { sxEntries } from "./sx";

export type IconButtonTone = "default" | "primary" | "onPrimary" | "danger";

export type IconButtonProps<C extends ElementType = "button"> = Omit<
  MuiIconButtonProps<C, { component?: C }>,
  "color" | "aria-label"
> & {
  /** Required accessible name for the icon action. Also shown as tooltip/title. */
  label: string;
  /**
   * When set, wraps the button in an MUI Tooltip (`true` uses `label`; a string overrides the
   * tooltip text, such as adding a keyboard shortcut). When omitted, sets the native `title`.
   */
  tooltip?: boolean | string;
  tooltipPlacement?: TooltipProps["placement"];
  /**
   * `primary` tints the icon in primary navy; `onPrimary` is for icons over a navy surface;
   * `danger` is red, only for an action that removes something.
   */
  tone?: IconButtonTone;
};

/**
 * The app's icon-only button primitive. Requires `label` so no icon action can ship without an
 * accessible name. For overflow (⋮) menus, prefer `ActionMenu` or `MoreActionsButton`.
 */
export function IconButton<C extends ElementType = "button">({
  label,
  tooltip,
  tooltipPlacement = "bottom",
  tone = "default",
  sx,
  ...props
}: IconButtonProps<C>) {
  const toneSx = {
    default: undefined,
    primary: { color: "primary.main" },
    onPrimary: onPrimaryIconButtonSx,
    danger: { color: "error.main" },
  }[tone];

  const button = (
    <MuiIconButton
      {...props}
      aria-label={label}
      title={tooltip === undefined ? label : undefined}
      sx={[...(toneSx ? [toneSx] : []), ...sxEntries(sx)]}
    />
  );

  if (!tooltip) {
    return button;
  }
  const tooltipTitle = tooltip === true ? label : tooltip;
  return (
    <Tooltip title={tooltipTitle} placement={tooltipPlacement}>
      {button}
    </Tooltip>
  );
}
