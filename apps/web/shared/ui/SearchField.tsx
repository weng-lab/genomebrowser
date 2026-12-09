"use client";

import Search from "@mui/icons-material/Search";
import InputAdornment from "@mui/material/InputAdornment";
import type { SxProps, Theme } from "@mui/material/styles";
import { TextField } from "./TextField";

export type SearchFieldProps = {
  /** Accessible name for the search input; defaults to `placeholder`. */
  label?: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  fullWidth?: boolean;
  sx?: SxProps<Theme>;
};

/**
 * A compact search input with a leading search icon and `type="search"` semantics.
 * Used across panels and pages (sessions, collections, tracks) so every filter box looks and
 * behaves alike. For general text entry, use `TextField`.
 */
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  disabled = false,
  fullWidth = true,
  sx,
}: SearchFieldProps) {
  return (
    <TextField
      type="search"
      fullWidth={fullWidth}
      disabled={disabled}
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      slotProps={{
        htmlInput: { "aria-label": label ?? placeholder },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <Search fontSize="small" />
            </InputAdornment>
          ),
        },
      }}
      sx={sx}
    />
  );
}
