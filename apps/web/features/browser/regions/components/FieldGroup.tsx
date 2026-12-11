"use client";

import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { FormCardActions } from "../../../../shared/ui/FormCard";
import { formCardSx } from "../../../../shared/ui/tokens";

type FieldGroupProps = {
  /** The group's accessible name, such as Coordinates. */
  label: string;
  /** Why the fields do not apply, shown below them, with its ID so a field can name it. */
  error?: { id: string; text: string } | null;
  /** Called by Escape, and by Cancel, which close the fields but not what holds them. */
  onCancel: () => void;
  /** Draws a border around the fields, to set them apart within a larger form. */
  framed?: boolean;
  children: ReactNode;
};

/**
 * Fields for one way of giving a region, set into a larger form: the fields, why they do not
 * apply, then Apply and Cancel. Escape here leaves the fields, not the form.
 */
export function FieldGroup({ label, error, onCancel, framed = true, children }: FieldGroupProps) {
  return (
    <Paper
      component="fieldset"
      variant="outlined"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key !== "Escape") {
          return;
        }
        event.stopPropagation();
        onCancel();
      }}
      sx={{
        ...formCardSx,
        m: 0,
        minWidth: 0,
        ...(framed ? {} : { border: 0, bgcolor: "transparent" }),
      }}
    >
      {children}
      {error ? (
        <Typography id={error.id} variant="body2" color="error">
          {error.text}
        </Typography>
      ) : null}
      <FormCardActions submitLabel="Apply" onCancel={onCancel} />
    </Paper>
  );
}
