"use client";

import ListItemIcon from "@mui/material/ListItemIcon";
import MenuItem from "@mui/material/MenuItem";
import MuiTextField from "@mui/material/TextField";
import type { SxProps, Theme } from "@mui/material/styles";
import { useState, type ReactNode } from "react";
import { useOverlayDismissed } from "./OverlayDismissalBoundary";
import { tokens } from "./tokens";

export type SelectOption<Value extends string = string> = {
  value: Value;
  label: string;
  disabled?: boolean;
  /** An icon before the label in the menu, such as for an option that creates something. */
  icon?: ReactNode;
  /** Sets the option apart from those above it with a line, in the menu. */
  divider?: boolean;
};

export type SelectFieldProps<Value extends string = string> = {
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onChange: (value: Value) => void;
  /**
   * Renders a native `<select>` for dense table-like forms (such as track review rows) where
   * a custom popover would feel heavy. Defaults to `false`.
   */
  native?: boolean;
  /** Optional empty choice shown first (typically with `native` when an unset value is allowed). */
  emptyOption?: string;
  disabled?: boolean;
  error?: boolean;
  helperText?: string;
  fullWidth?: boolean;
  sx?: SxProps<Theme>;
};

const fieldSx = {
  "& .MuiOutlinedInput-root": { borderRadius: tokens.radius.button },
} as const;

/**
 * The app's dropdown choice primitive: compact (`size="small"`), full-width by default, with a
 * rounded outline and rounded menu surface. Supports `native` mode for dense forms.
 * For free text entry, use `TextField`; for action menus triggered by a button, `ActionMenu`.
 */
export function SelectField<Value extends string = string>({
  label,
  value,
  options,
  onChange,
  native = false,
  emptyOption,
  disabled = false,
  error = false,
  helperText,
  fullWidth = true,
  sx,
}: SelectFieldProps<Value>) {
  const dismissed = useOverlayDismissed();
  const [open, setOpen] = useState(false);
  if ((disabled || dismissed) && open) setOpen(false);
  return (
    <MuiTextField
      select
      size="small"
      fullWidth={fullWidth}
      label={label}
      value={value}
      disabled={disabled}
      error={error}
      helperText={helperText}
      onChange={(event) => onChange(event.target.value as Value)}
      slotProps={{
        inputLabel: native || emptyOption !== undefined ? { shrink: true } : undefined,
        select: native
          ? { native: true }
          : {
              open: open && !dismissed,
              onOpen: () => {
                if (!dismissed) setOpen(true);
              },
              onClose: () => setOpen(false),
              MenuProps: {
                disableRestoreFocus: dismissed,
                slotProps: {
                  paper: { inert: dismissed, sx: { borderRadius: tokens.radius.overlay } },
                },
              },
              // The field shows the chosen option's label, without the icon its menu item has.
              renderValue: (chosen) =>
                options.find((option) => option.value === chosen)?.label ?? emptyOption,
            },
      }}
      sx={[fieldSx, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    >
      {emptyOption !== undefined &&
        (native ? (
          <option value="">{emptyOption}</option>
        ) : (
          <MenuItem value="">{emptyOption}</MenuItem>
        ))}
      {options.map((option, index) =>
        native ? (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ) : (
          <MenuItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            // The select makes every child an option, so the line is the option above's border.
            divider={options[index + 1]?.divider}
          >
            {option.icon && <ListItemIcon>{option.icon}</ListItemIcon>}
            {option.label}
          </MenuItem>
        ),
      )}
    </MuiTextField>
  );
}
