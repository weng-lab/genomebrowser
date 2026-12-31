"use client";

import { useRouter } from "next/navigation";
import { StatusSnackbar } from "../../../shared/ui/StatusSnackbar";
import { UndoSnackbar } from "../../../shared/ui/UndoSnackbar";
import { useCollections } from "../CollectionsProvider";

/**
 * Collection changes and adds to the session can offer Undo. Only the latest offer
 * applies. A notice with a link ends when the link is followed.
 */
export function CollectionsNotice() {
  const notice = useCollections((state) => state.notice);
  const undo = useCollections((state) => state.undo);
  const dismiss = useCollections((state) => state.dismiss);
  const router = useRouter();
  const status = notice && !notice.undoable ? notice : undefined;
  const link = notice?.link;
  return (
    <>
      <UndoSnackbar
        id={notice?.undoable ? notice.key : undefined}
        message={notice?.undoable ? notice.message : ""}
        onUndo={() => void undo()}
        onClose={() => void dismiss()}
        action={
          link && {
            label: link.label,
            onClick: () => {
              // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
              void dismiss();
              router.push(link.href);
            },
          }
        }
      />
      <StatusSnackbar
        id={status?.key}
        message={status?.message ?? ""}
        severity={status?.severity}
        onClose={() => void dismiss()}
      />
    </>
  );
}
