"use client";

import { useEffect, useRef } from "react";
import { Button } from "./Button";
import { Notification } from "./NotificationStack";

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
  /** Another action offered before Undo, such as going to what was changed. It ends the offer. */
  action?: { label: string; onClick: () => void };
};

/** Only the latest offer is actionable. Replacing it also replaces its countdown. */
export function UndoSnackbar({
  id,
  message,
  onUndo,
  onClose,
  focusAfterUndo,
  action,
}: UndoSnackbarProps) {
  if (id === undefined) return null;
  return (
    <Notification
      key={id}
      message={message}
      duration={6000}
      onClose={onClose}
      actions={
        <>
          {action && (
            <Button size="small" onClick={action.onClick}>
              {action.label}
            </Button>
          )}
          <UndoButton onUndo={onUndo} focusAfterUndo={focusAfterUndo} />
        </>
      }
    />
  );
}

/**
 * Undo, which takes focus when it appears if nothing has it, and passes focus on when pressed,
 * before it goes away with the offer.
 */
function UndoButton({
  onUndo,
  focusAfterUndo,
}: {
  onUndo: () => void;
  focusAfterUndo: UndoSnackbarProps["focusAfterUndo"];
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) button.current?.focus();
  }, []);
  return (
    <Button
      ref={button}
      size="small"
      onClick={() => {
        onUndo();
        // Once what Undo brought back has rendered.
        requestAnimationFrame(() => {
          const active = document.activeElement;
          if (active && active !== document.body && active !== button.current) return;
          focusAfterUndo?.()?.focus();
        });
      }}
    >
      Undo
    </Button>
  );
}
