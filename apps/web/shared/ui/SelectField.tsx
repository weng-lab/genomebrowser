"use client";

import MenuItem from "@mui/material/MenuItem";
import MuiTextField from "@mui/material/TextField";
import type { SxProps, Theme } from "@mui/material/styles";
import { tokens } from "./tokens";
import { sxEntries } from "./sx";

export type SelectOption<Value extends string = string> = {
  value: Value;
  label: string;
  disabled?: boolean;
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
              MenuProps: { slotProps: { paper: { sx: { borderRadius: tokens.radius.overlay } } } },
            },
      }}
      sx={[fieldSx, ...sxEntries(sx)]}
    >
      {emptyOption !== undefined &&
        (native ? (
          <option value="">{emptyOption}</option>
        ) : (
          <MenuItem value="">{emptyOption}</MenuItem>
        ))}
      {options.map((option) =>
        native ? (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ) : (
          <MenuItem key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}
          </MenuItem>
        ),
      )}
    </MuiTextField>
  );
}
