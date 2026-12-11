"use client";

import Portal from "@mui/material/Portal";
import Snackbar from "@mui/material/Snackbar";
import { useState } from "react";

export type StatusSeverity = "info" | "error";

type StatusSnackbarProps = {
  /**
   * Names the notice, such as by what it reports. Undefined hides it. A new ID replaces the shown
   * notice and restarts its time, even with the same message.
   */
  id: string | undefined;
  /** What was done, or why it failed, such as “Added 2 tracks”. */
  message: string;
  /** `error` stays longer, in the error color, and is announced at once. Defaults to `info`. */
  severity?: StatusSeverity;
  /** Called once the notice times out or Escape dismisses it. */
  onClose: () => void;
  /** Where along the bottom the notice sits, such as clear of a side panel's buttons. */
  horizontal?: "left" | "center";
};

/**
 * A short notice at the bottom of the page, at the left unless placed elsewhere, reporting what
 * was just done or why it failed, with nothing to act on. To offer Undo, use `UndoSnackbar`; for
 * an error that needs attention where it happened, `InlineAlert`.
 */
export function StatusSnackbar({
  id,
  message,
  severity = "info",
  onClose,
  horizontal = "left",
}: StatusSnackbarProps) {
  // The last notice stays while it fades out.
  const [shown, setShown] = useState({ id, message, severity });
  if (
    id !== undefined &&
    (id !== shown.id || message !== shown.message || severity !== shown.severity)
  ) {
    setShown({ id, message, severity });
  }
  const error = shown.severity === "error";
  return (
    // At the end of the page, so a modal already open, such as a menu, does not hide it from
    // screen readers.
    <Portal>
      <Snackbar
        key={shown.id}
        open={id !== undefined}
        message={shown.message}
        autoHideDuration={error ? 8000 : 4000}
        onClose={(_, reason) => {
          // Clicks elsewhere leave the notice up.
          if (reason !== "clickaway") {
            onClose();
          }
        }}
        anchorOrigin={{ vertical: "bottom", horizontal }}
        slotProps={{
          content: {
            role: error ? "alert" : "status",
            sx: error ? { bgcolor: "error.dark" } : undefined,
          },
        }}
      />
    </Portal>
  );
}
