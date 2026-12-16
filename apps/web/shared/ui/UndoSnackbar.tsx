"use client";

import Button from "@mui/material/Button";
import Portal from "@mui/material/Portal";
import Snackbar from "@mui/material/Snackbar";
import type { SnackbarCloseReason } from "@mui/material/Snackbar";
import { useEffect, useRef, useState } from "react";
import type { SyntheticEvent } from "react";

/** How long the offer stays up. It waits while hovered and while Undo has keyboard focus. */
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
  /**
   * Called once the offer ends without Undo, when it times out or Escape dismisses it from
   * within the offer.
   */
  onClose: () => void;
  /**
   * What takes focus after Undo, such as a list row it brought back, when focus would
   * otherwise be lost with the offer.
   */
  focusAfterUndo?: () => HTMLElement | null | undefined;
  /** Where along the bottom the offer sits, such as clear of a side panel's buttons. */
  horizontal?: "left" | "center";
  /** Another action offered before Undo, such as going to what was changed. It ends the offer. */
  action?: { label: string; onClick: () => void };
};

/**
 * A short offer at the bottom of the page, at the left unless placed elsewhere, to undo what was
 * just done. When that took away what had focus, such as a deleted list row, Undo takes focus,
 * so the keyboard can reach it.
 */
export function UndoSnackbar({
  id,
  message,
  onUndo,
  onClose,
  focusAfterUndo,
  horizontal = "left",
  action,
}: UndoSnackbarProps) {
  // The last offer stays while it fades out.
  const [shown, setShown] = useState({ id, message });
  if (id !== undefined && (id !== shown.id || message !== shown.message)) {
    setShown({ id, message });
  }
  const [focused, setFocused] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = (event: Event | SyntheticEvent | null, reason?: SnackbarCloseReason) => {
    // Clicks elsewhere, such as on the next row to delete, leave the offer up.
    if (reason === "clickaway") {
      return;
    }
    // Escape reaches the offer from anywhere, such as when cancelling a form or a rename.
    const target = event?.target;
    if (reason === "escapeKeyDown" && !(target instanceof Node && root.current?.contains(target))) {
      return;
    }
    onClose();
  };
  return (
    // At the end of the page, so a modal already open, such as a menu, does not hide it from
    // screen readers.
    <Portal>
      <Snackbar
        key={shown.id}
        ref={root}
        open={id !== undefined}
        message={shown.message}
        autoHideDuration={focused ? null : offerDuration}
        // The time runs while the user is in another window, so it cannot wait indefinitely.
        disableWindowBlurListener
        onClose={close}
        anchorOrigin={{ vertical: "bottom", horizontal }}
        action={
          <>
            {action && (
              <Button size="small" onClick={action.onClick}>
                {action.label}
              </Button>
            )}
            <UndoButton
              onUndo={onUndo}
              onKeyboardFocus={setFocused}
              focusAfterUndo={focusAfterUndo}
            />
          </>
        }
      />
    </Portal>
  );
}

/**
 * Undo, which takes focus when it appears if nothing has it, and passes focus on when pressed,
 * before it goes away with the offer.
 */
function UndoButton({
  onUndo,
  onKeyboardFocus,
  focusAfterUndo,
}: {
  onUndo: () => void;
  onKeyboardFocus: (focused: boolean) => void;
  focusAfterUndo: UndoSnackbarProps["focusAfterUndo"];
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) {
      button.current?.focus();
    }
    return () => onKeyboardFocus(false);
  }, [onKeyboardFocus]);
  return (
    <Button
      ref={button}
      size="small"
      onClick={() => {
        onUndo();
        // Once what Undo brought back has rendered.
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (active && active !== document.body && active !== button.current) {
            return;
          }
          focusAfterUndo?.()?.focus();
        });
      }}
      onFocusVisible={() => onKeyboardFocus(true)}
      onBlur={() => onKeyboardFocus(false)}
    >
      Undo
    </Button>
  );
}
