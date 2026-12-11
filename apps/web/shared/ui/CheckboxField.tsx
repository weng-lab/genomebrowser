"use client";

import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import type { FormControlLabelProps } from "@mui/material/FormControlLabel";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

export type CheckboxFieldProps = {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Compact (`small`, default) for checklists and forms, or `medium` for standalone options. */
  size?: "small" | "medium";
  slotProps?: FormControlLabelProps["slotProps"];
  sx?: SxProps<Theme>;
};

/**
 * A labeled checkbox primitive for selecting one or more items in a form or dialog.
 * For immediate on/off account or feature settings, use `SwitchField` instead.
 */
export function CheckboxField({
  label,
  checked,
  onChange,
  disabled = false,
  size = "small",
  slotProps,
  sx,
}: CheckboxFieldProps) {
  return (
    <FormControlLabel
      label={label}
      disabled={disabled}
      slotProps={slotProps}
      sx={sx}
      control={
        <Checkbox
          size={size}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
      }
    />
  );
}
