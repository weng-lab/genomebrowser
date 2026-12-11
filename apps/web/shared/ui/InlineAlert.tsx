"use client";

import Alert from "@mui/material/Alert";
import type { AlertColor } from "@mui/material/Alert";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { tokens } from "./tokens";
import { sxEntries } from "./sx";

export type InlineAlertProps = {
  /** Semantic severity — reserve error/warning/success for real status, never decoration. */
  severity: AlertColor;
  /** Optional inline recovery button shown at the right edge (such as "Retry" or "Try again"). */
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
  sx?: SxProps<Theme>;
};

/**
 * An inline banner for errors, warnings, or status notices that require attention, with an
 * optional recovery button. For quiet one-line loading/signed-out status, use `StatusMessage`;
 * for transient toast notices with Undo, use `UndoSnackbar`.
 */
export function InlineAlert({ severity, actionLabel, onAction, children, sx }: InlineAlertProps) {
  return (
    <Alert
      severity={severity}
      action={
        actionLabel && onAction ? (
          <Button variant="neutral" size="small" onClick={onAction} sx={{ color: "inherit" }}>
            {actionLabel}
          </Button>
        ) : undefined
      }
      sx={[{ borderRadius: tokens.radius.button }, ...sxEntries(sx)]}
    >
      {children}
    </Alert>
  );
}
