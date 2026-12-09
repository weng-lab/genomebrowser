"use client";

import { StatusSnackbar } from "../../../shared/ui/StatusSnackbar";
import { UndoSnackbar } from "../../../shared/ui/UndoSnackbar";
import { useCollections } from "../CollectionsProvider";

/**
 * What the latest collections operation did, or what the Tracks panel added to the session, at
 * the bottom center: one message at a time, clear of the browser's left panel and its buttons.
 * Deletions and changes to a collection offer Undo; a deletion goes through once its offer ends.
 */
export function CollectionsNotice() {
  const notice = useCollections((state) => state.notice);
  const undo = useCollections((state) => state.undo);
  const dismiss = useCollections((state) => state.dismiss);
  const status = notice && !notice.undoable ? notice : undefined;
  return (
    <>
      <UndoSnackbar
        id={notice?.undoable ? notice.key : undefined}
        message={notice?.undoable ? notice.message : ""}
        onUndo={() => void undo()}
        onClose={() => void dismiss()}
        horizontal="center"
      />
      <StatusSnackbar
        id={status?.key}
        message={status?.message ?? ""}
        severity={status?.severity}
        onClose={() => void dismiss()}
        horizontal="center"
      />
    </>
  );
}
