"use client";

import Button from "@mui/material/Button";
import Portal from "@mui/material/Portal";
import Snackbar, { type SnackbarCloseReason } from "@mui/material/Snackbar";
import { useEffect, useRef, useState } from "react";

/**
 * How long the offer stays up. It waits while hovered, while Undo has keyboard focus, and
 * while the window is in the background.
 */
const offerDuration = 6000;

type UndoSnackbarProps = {
  /**
   * Names the offer, such as by what it would undo. Undefined hides it. A new ID replaces the
   * shown offer and restarts its time, even with the same message.
   */
  id: string | undefined;
  /** What was done, such as “Deleted Alpha”. */
  message: string;
  onUndo: () => void;
  /** Called once the offer ends without Undo, when it times out or Escape dismisses it. */
  onClose: () => void;
};

/**
 * A short offer at the bottom left to undo what was just done. When that took away what had
 * focus, such as a deleted list row, Undo takes focus, so the keyboard can reach it.
 */
export function UndoSnackbar({ id, message, onUndo, onClose }: UndoSnackbarProps) {
  // The last offer stays while it fades out.
  const [shown, setShown] = useState({ id, message });
  if (id !== undefined && (id !== shown.id || message !== shown.message)) setShown({ id, message });
  const [focused, setFocused] = useState(false);
  // Clicks elsewhere, such as on the next row to delete, leave the offer up.
  const close = (_event: unknown, reason?: SnackbarCloseReason) => {
    if (reason !== "clickaway") onClose();
  };
  return (
    // At the end of the page, so a modal already open, such as a menu, does not hide it from
    // screen readers.
    <Portal>
      <Snackbar
        key={shown.id}
        open={id !== undefined}
        message={shown.message}
        autoHideDuration={focused ? null : offerDuration}
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        action={<UndoButton onUndo={onUndo} onKeyboardFocus={setFocused} />}
      />
    </Portal>
  );
}

/** Undo, which takes focus when it appears if nothing has it. */
function UndoButton({
  onUndo,
  onKeyboardFocus,
}: {
  onUndo: () => void;
  onKeyboardFocus: (focused: boolean) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) button.current?.focus();
    return () => onKeyboardFocus(false);
  }, [onKeyboardFocus]);
  return (
    <Button
      ref={button}
      size="small"
      onClick={onUndo}
      onFocusVisible={() => onKeyboardFocus(true)}
      onBlur={() => onKeyboardFocus(false)}
    >
      Undo
    </Button>
  );
}
