"use client";

import Box from "@mui/material/Box";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import type { ReactNode, SyntheticEvent } from "react";
import { Button } from "./Button";
import { useDialogBusy } from "./ModalDialog";
import { dialogActionsSx, dialogFieldsSx } from "./tokens";

export type DialogFormProps = {
  title: string;
  /** Optional introductory sentence above the stacked fields. */
  description?: ReactNode;
  /** The primary submit button's label, such as "Create collection". */
  submitLabel: string;
  submitDisabled?: boolean;
  /**
   * Shows a spinner on the submit button while saving. Until it settles, nothing closes the
   * dialog: Submit and Cancel are disabled, and the dialog ignores Escape and its backdrop.
   */
  submitting?: boolean;
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  onSubmit: () => void;
  onCancel: () => void;
  /** Form fields, stacked with consistent spacing. */
  children: ReactNode;
};

/**
 * A dialog's content as a form: a title, optional description, stacked fields, then Cancel
 * and a filled primary submit button. Render it inside a component that holds form state
 * wrapped in `ModalDialog`, so closing the dialog unmounts the form and resets its state.
 * For an inline panel form, use `FormCard`; to confirm an action, `ConfirmDialog`.
 */
export function DialogForm({
  title,
  description,
  submitLabel,
  submitDisabled = false,
  submitting = false,
  cancelLabel = "Cancel",
  onSubmit,
  onCancel,
  children,
}: DialogFormProps) {
  // A save can't be called back once sent, so closing the dialog would leave it running unseen.
  useDialogBusy(submitting);
  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <Box component="form" onSubmit={handleSubmit}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={dialogFieldsSx}>
        {description && <DialogContentText>{description}</DialogContentText>}
        {children}
      </DialogContent>
      <DialogActions disableSpacing sx={dialogActionsSx}>
        <Button variant="neutral" disabled={submitting} onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="submit" variant="primary" disabled={submitDisabled} loading={submitting}>
          {submitLabel}
        </Button>
      </DialogActions>
    </Box>
  );
}
