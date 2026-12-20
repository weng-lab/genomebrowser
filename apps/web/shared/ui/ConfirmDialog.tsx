"use client";

import DialogContentText from "@mui/material/DialogContentText";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { ModalDialog } from "./ModalDialog";
import { useOverlayDismissed } from "./OverlayDismissalBoundary";

export type ConfirmAlternative = {
  label: string;
  onConfirm: () => void;
};

export type ConfirmSecondaryAction = {
  label: string;
  onClick: () => void;
};

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  text: ReactNode;
  /** The filled confirm button's label, such as "Delete all" or "Switch". */
  confirmLabel: string;
  /** `danger` fills the confirm button red for destructive actions. Defaults to `primary`. */
  tone?: "primary" | "danger";
  /** Defaults to "Cancel". */
  cancelLabel?: string;
  /** A narrower destructive choice pinned to the left edge (such as "Delete all but current"). */
  alternative?: ConfirmAlternative;
  /** An optional non-destructive extra choice between Cancel and Confirm (such as "Try again"). */
  secondaryAction?: ConfirmSecondaryAction;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * A modal dialog that confirms an action before running it: title, explanation, Cancel,
 * optional extra choices, and a filled primary or danger confirm button. Confirming closes
 * the dialog first, then runs the action.
 * For dialogs that collect user input, use `ModalDialog` + `DialogForm`.
 */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  tone = "primary",
  cancelLabel = "Cancel",
  alternative,
  secondaryAction,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dismissed = useOverlayDismissed();
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      title={title}
      actions={
        <>
          {alternative && (
            <Button
              variant="danger-outline"
              onClick={() => {
                if (dismissed) return;
                alternative.onConfirm();
                onClose();
              }}
              sx={{ mr: "auto" }}
            >
              {alternative.label}
            </Button>
          )}
          <Button variant="neutral" onClick={onClose}>
            {cancelLabel}
          </Button>
          {secondaryAction && (
            <Button
              variant="ghost"
              onClick={() => {
                if (dismissed) return;
                secondaryAction.onClick();
                onClose();
              }}
            >
              {secondaryAction.label}
            </Button>
          )}
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={() => {
              if (dismissed) return;
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <DialogContentText>{text}</DialogContentText>
    </ModalDialog>
  );
}
