"use client";

import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { formCardSx } from "./tokens";

export type FormCardProps = {
  id?: string;
  /** The form's accessible name. */
  label: string;
  onSubmit: () => void;
  /** Called by Escape, and by the actions' Cancel button. */
  onCancel: () => void;
  /** The ID of text describing the form, such as why it could not be submitted. */
  describedBy?: string;
  children: ReactNode;
};

/**
 * A short form on a bordered card, set into a panel below what opened it (such as a section
 * header's add button). Escape cancels. For a modal form in a dialog, use `ModalDialog` +
 * `DialogForm`.
 */
export function FormCard({ id, label, onSubmit, onCancel, describedBy, children }: FormCardProps) {
  return (
    <Paper
      id={id}
      component="form"
      variant="outlined"
      aria-label={label}
      aria-describedby={describedBy}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onCancel();
      }}
      sx={{ ...formCardSx, bgcolor: "background.default" }}
    >
      {children}
    </Paper>
  );
}

export type FormCardActionsProps = {
  submitLabel: string;
  /** Disables the submit button, such as while what it does cannot be done. */
  submitDisabled?: boolean;
  onCancel: () => void;
  /** Which end of the card the buttons sit at. Defaults to the start. */
  align?: "start" | "end";
};

/** Cancel followed by the card's primary submit button. */
export function FormCardActions({
  submitLabel,
  submitDisabled,
  onCancel,
  align = "start",
}: FormCardActionsProps) {
  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: `flex-${align}`, gap: 1 }}>
      <Button type="button" variant="neutral" size="small" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" size="small" disabled={submitDisabled}>
        {submitLabel}
      </Button>
    </Box>
  );
}
