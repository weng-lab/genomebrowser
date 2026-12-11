"use client";

import MuiButton from "@mui/material/Button";
import type { ButtonProps as MuiButtonProps } from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ElementType } from "react";
import { tokens } from "./tokens";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "neutral"
  | "danger"
  | "danger-outline"
  | "danger-ghost";

export type ButtonProps<C extends ElementType = "button"> = Omit<
  MuiButtonProps<C, { component?: C }>,
  "variant" | "color" | "size" | "disableElevation" | "loading"
> & {
  /**
   * Visual hierarchy of the action. Defaults to `ghost` (text button in primary ink).
   * Use `primary` for the main action, `secondary` for outlined peer actions, `neutral` for
   * Cancel/Close/Discard, and `danger*` only for destructive actions.
   */
  variant?: ButtonVariant;
  /** `small` for compact bars and cards; `medium` (default) for dialogs and page headers. */
  size?: "small" | "medium";
  /** Disables the button and replaces its leading icon with a spinner while work is in flight. */
  loading?: boolean;
};

const muiMapping: Record<
  ButtonVariant,
  { variant: MuiButtonProps["variant"]; color: MuiButtonProps["color"]; extraSx?: SxProps<Theme> }
> = {
  primary: { variant: "contained", color: "primary" },
  secondary: { variant: "outlined", color: "primary" },
  ghost: { variant: "text", color: "primary" },
  neutral: { variant: "text", color: "inherit", extraSx: { color: "text.primary" } },
  danger: { variant: "contained", color: "error" },
  "danger-outline": { variant: "outlined", color: "error" },
  "danger-ghost": { variant: "text", color: "error" },
};

const baseButtonSx = {
  px: 1.5,
  borderRadius: tokens.radius.button,
  textTransform: "none",
  typography: "body2",
  fontWeight: "fontWeightMedium",
  whiteSpace: "nowrap",
} as const;

/**
 * The app's standard button primitive: sentence-case, rounded, flat (`disableElevation`), with
 * semantic variants so screens keep one button hierarchy without restyling MUI directly.
 * For icon-only actions, use `IconButton`; for a row's overflow (⋮) menu, `ActionMenu`.
 */
export function Button<C extends ElementType = "button">({
  variant = "ghost",
  size = "medium",
  loading = false,
  disabled,
  startIcon,
  sx,
  ...props
}: ButtonProps<C>) {
  const mapped = muiMapping[variant];
  const leading = loading ? <CircularProgress size={14} color="inherit" /> : startIcon;
  return (
    <MuiButton
      {...props}
      variant={mapped.variant}
      color={mapped.color}
      size={size}
      disableElevation
      disabled={Boolean(disabled) || loading}
      startIcon={leading}
      sx={[
        baseButtonSx,
        ...(mapped.extraSx ? [mapped.extraSx] : []),
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    />
  );
}
