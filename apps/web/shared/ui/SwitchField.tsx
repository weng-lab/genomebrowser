"use client";

import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

export type SwitchFieldProps = {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  describedBy?: string;
  sx?: SxProps<Theme>;
};

/**
 * A labeled toggle switch for settings that apply immediately (such as enabling remote control).
 * For multi-select lists or options committed by a form's submit button, use `CheckboxField`.
 */
export function SwitchField({
  label,
  checked,
  onChange,
  disabled = false,
  describedBy,
  sx,
}: SwitchFieldProps) {
  return (
    <FormControlLabel
      label={label}
      disabled={disabled}
      sx={sx}
      control={
        <Switch
          slotProps={{ input: { "aria-describedby": describedBy } }}
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
      }
    />
  );
}
