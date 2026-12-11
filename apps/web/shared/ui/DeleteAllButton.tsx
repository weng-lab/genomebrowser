"use client";

import DeleteOutline from "@mui/icons-material/DeleteOutline";
import { useState } from "react";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import type { ConfirmAlternative } from "./ConfirmDialog";

export type DeleteAllButtonProps = {
  /** The button's label, such as “Delete all regions”. */
  label: string;
  disabled?: boolean;
  /** The confirmation's title, its text, and its delete button's label. */
  confirmTitle: string;
  confirmText: string;
  confirmLabel: string;
  /** Called once the deletion is confirmed, after the confirmation closes. */
  onDelete: () => void;
  /** A narrower deletion the confirmation also offers, such as all but the open item. */
  confirmAlternative?: ConfirmAlternative;
};

/**
 * A full-width destructive button at the foot of a panel that deletes everything in it after
 * asking via `ConfirmDialog`.
 */
export function DeleteAllButton({
  label,
  disabled,
  confirmTitle,
  confirmText,
  confirmLabel,
  onDelete,
  confirmAlternative,
}: DeleteAllButtonProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button
        fullWidth
        variant="danger-outline"
        startIcon={<DeleteOutline />}
        disabled={disabled}
        onClick={() => setConfirming(true)}
        // A quiet border at rest, keeping the panel footer calm until hovered.
        sx={{ borderColor: "divider" }}
      >
        {label}
      </Button>
      <ConfirmDialog
        open={confirming}
        title={confirmTitle}
        text={confirmText}
        confirmLabel={confirmLabel}
        tone="danger"
        onConfirm={onDelete}
        alternative={confirmAlternative}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
