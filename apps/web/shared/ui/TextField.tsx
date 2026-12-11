"use client";

import MuiTextField from "@mui/material/TextField";
import type { TextFieldProps as MuiTextFieldProps } from "@mui/material/TextField";
import { tokens } from "./tokens";
import { sxEntries } from "./sx";

export type TextFieldProps = Omit<MuiTextFieldProps, "select" | "variant">;

const inputRadiusSx = {
  "& .MuiOutlinedInput-root": { borderRadius: tokens.radius.button },
} as const;

/**
 * The app's standard text input primitive (single-line or multiline): compact (`size="small"`),
 * full-width by default, with the design system's rounded outline.
 * For search boxes, use `SearchField`; for choosing from a fixed list of options, `SelectField`.
 */
export function TextField({ size = "small", fullWidth = true, sx, ...props }: TextFieldProps) {
  return (
    <MuiTextField
      {...props}
      variant="outlined"
      size={size}
      fullWidth={fullWidth}
      sx={[inputRadiusSx, ...sxEntries(sx)]}
    />
  );
}
