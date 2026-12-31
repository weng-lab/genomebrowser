"use client";

import type { ReactNode } from "react";
import { Notification, NotificationStack } from "../../../shared/ui/NotificationStack";
import { UndoSnackbar } from "../../../shared/ui/UndoSnackbar";
import { Button } from "../../../shared/ui/Button";
import { useSession } from "../SessionProvider";

export function SessionNotifications({ children }: { children: ReactNode }) {
  return (
    <NotificationStack>
      <SessionAlert />
      <SessionDeleted />
      {children}
    </NotificationStack>
  );
}

function SessionAlert() {
  const error = useSession((session) => session.error);
  const unsaveable = useSession(
    (session) => session.saveStatus === "failed" || session.saveStatus === "conflict",
  );
  const conflict = useSession((session) => session.saveStatus === "conflict");
  const overwrite = useSession((session) => session.overwrite);
  const close = useSession((session) => session.close);
  if (!error && !unsaveable) return null;
  return (
    <Notification
      key={unsaveable ? "save" : error}
      severity="error"
      message={error ?? "Changes to this session have not been saved."}
      duration={unsaveable ? null : undefined}
      actions={
        unsaveable && (
          <>
            {conflict && (
              <Button variant="danger-ghost" size="small" onClick={() => void overwrite()}>
                Save over it
              </Button>
            )}
            <Button
              variant="danger-ghost"
              size="small"
              onClick={() => void close({ discard: true })}
            >
              Close without saving
            </Button>
          </>
        )
      }
    />
  );
}

/**
 * Offers to undo the latest deletion, of one session or many, which goes through once the
 * offer ends.
 */
function SessionDeleted() {
  // The deleted sessions name the offer: each deletion takes away different ones.
  const id = useSession(({ deleted }) => deleted?.map(({ id }) => id).join(" "));
  const message = useSession(({ deleted }) =>
    deleted?.length === 1 ? `Deleted ${deleted[0].name}` : `Deleted ${deleted?.length} sessions`,
  );
  const first = useSession(({ deleted }) => deleted?.[0].id);
  const undoDelete = useSession((state) => state.undoDelete);
  const confirmDelete = useSession((state) => state.confirmDelete);
  return (
    <UndoSnackbar
      id={id}
      message={message}
      onUndo={() => void undoDelete()}
      onClose={() => void confirmDelete()}
      // The first restored session's actions, where a listed session shows them.
      focusAfterUndo={() =>
        document.querySelector<HTMLElement>(`[data-session-actions="${first}"]`)
      }
    />
  );
}
