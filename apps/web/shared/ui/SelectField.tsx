"use client";

import ListItemIcon from "@mui/material/ListItemIcon";
import ListSubheader from "@mui/material/ListSubheader";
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
  /** A heading for the option, shown once above it and the options next to it that share it. */
  group?: string;
};

export type SelectFieldProps<Value extends string = string> = {
  label: string;
  value: Value;
  options: readonly SelectOption<Value>[];
  onChange: (value: Value) => void;
  /** An empty choice shown first, for a value that can be left unset. */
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
 * A heading among a select's options, which can't be chosen. It leaves out what the select gives
 * each of its children, which would make an option of it.
 */
export function SelectHeading({ children }: { children: string }) {
  return (
    <ListSubheader role="presentation" disableSticky sx={{ lineHeight: 2.25, fontSize: 12 }}>
      {children}
    </ListSubheader>
  );
}
// The menu's own mark for an item to pass over when it opens.
SelectHeading.muiSkipListHighlight = true;

/**
 * The app's dropdown choice primitive: compact (`size="small"`), full-width by default, with a
 * rounded outline and rounded menu surface.
 * For free text entry, use `TextField`; for action menus triggered by a button, `ActionMenu`.
 */
export function SelectField<Value extends string = string>({
  label,
  value,
  options,
  onChange,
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
        inputLabel: emptyOption !== undefined ? { shrink: true } : undefined,
        select: {
          open: open && !dismissed,
          onOpen: () => {
            if (!dismissed) setOpen(true);
          },
          onClose: () => setOpen(false),
          displayEmpty: emptyOption !== undefined,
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
      {emptyOption !== undefined && <MenuItem value="">{emptyOption}</MenuItem>}
      {options.flatMap((option, index) => [
        option.group !== undefined && option.group !== options[index - 1]?.group && (
          <SelectHeading key={`heading:${option.group}`}>{option.group}</SelectHeading>
        ),
        <MenuItem
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          // The select makes every child an option, so the line is the option above's border.
          divider={options[index + 1]?.divider}
        >
          {option.icon && <ListItemIcon>{option.icon}</ListItemIcon>}
          {option.label}
        </MenuItem>,
      ])}
    </MuiTextField>
  );
}
