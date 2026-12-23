"use client";

import Alert, { type AlertColor } from "@mui/material/Alert";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { tokens } from "./tokens";

export type InlineAlertProps = {
  /** Semantic severity — reserve error/warning/success for real status, never decoration. */
  severity: AlertColor;
  /** Optional inline recovery button shown at the right edge (such as "Retry" or "Try again"). */
  actionLabel?: string;
  onAction?: () => void;
  /** A second button after it, such as "Revert", for another way out of the same problem. */
  secondActionLabel?: string;
  onSecondAction?: () => void;
  /** `false` leaves out the severity's icon, for a short notice in a narrow space. */
  icon?: false;
  children: ReactNode;
  sx?: SxProps<Theme>;
};

/**
 * An inline banner for errors, warnings, or status notices that require attention, with
 * optional recovery buttons. For quiet one-line loading/signed-out status, use `StatusMessage`;
 * for transient toast notices with Undo, use `UndoSnackbar`.
 */
export function InlineAlert({
  severity,
  actionLabel,
  onAction,
  secondActionLabel,
  onSecondAction,
  icon,
  children,
  sx,
}: InlineAlertProps) {
  return (
    <Alert
      severity={severity}
      icon={icon}
      action={
        actionLabel && onAction ? (
          <>
            <Button variant="neutral" size="small" onClick={onAction} sx={{ color: "inherit" }}>
              {actionLabel}
            </Button>
            {secondActionLabel && onSecondAction && (
              <Button
                variant="neutral"
                size="small"
                onClick={onSecondAction}
                sx={{ color: "inherit" }}
              >
                {secondActionLabel}
              </Button>
            )}
          </>
        ) : undefined
      }
      sx={[{ borderRadius: tokens.radius.button }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    >
      {children}
    </Alert>
  );
}
