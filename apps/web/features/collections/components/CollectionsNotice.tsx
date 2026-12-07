"use client";

import Portal from "@mui/material/Portal";
import Snackbar from "@mui/material/Snackbar";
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
  return (
    <>
      <UndoSnackbar
        id={notice?.undoable ? notice.key : undefined}
        message={notice?.undoable ? notice.message : ""}
        onUndo={() => void undo()}
        onClose={() => void dismiss()}
        horizontal="center"
      />
      <Portal>
        <Snackbar
          key={notice?.undoable ? undefined : notice?.key}
          open={notice !== undefined && !notice.undoable}
          message={notice?.message}
          autoHideDuration={notice?.severity === "error" ? 8000 : 4000}
          onClose={(_, reason) => {
            // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
            if (reason !== "clickaway") void dismiss();
          }}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
          slotProps={{
            content: {
              role: notice?.severity === "error" ? "alert" : "status",
              sx: notice?.severity === "error" ? { bgcolor: "error.dark" } : undefined,
            },
          }}
        />
      </Portal>
    </>
  );
}
