"use client";

import { useRouter } from "next/navigation";
import { StatusSnackbar } from "../../../shared/ui/StatusSnackbar";
import { UndoSnackbar } from "../../../shared/ui/UndoSnackbar";
import { useCollectionNotice, useCollections } from "../CollectionsProvider";

/**
 * What the latest collections operation did, or what was added to the session, at the bottom
 * center: one message at a time, clear of the browser's left panel and its buttons. Deletions,
 * changes to a collection, and adds to the session offer Undo; a deletion goes through once its
 * offer ends. A notice with a link, such as Open after an add, ends when the link is followed.
 */
export function CollectionsNotice() {
  const current = useCollectionNotice();
  const assembly = useCollections((state) => state.assembly);
  const notice = current?.notice;
  const message =
    notice && current.assembly !== assembly
      ? `${current.assembly} · ${notice.message}`
      : notice?.message;
  const router = useRouter();
  const status = notice && !notice.undoable ? notice : undefined;
  const link = notice?.link;
  return (
    <>
      <UndoSnackbar
        id={notice?.undoable ? notice.key : undefined}
        message={notice?.undoable ? (message ?? "") : ""}
        onUndo={() => void current?.undo()}
        onClose={() => void current?.dismiss()}
        horizontal="center"
        action={
          link && {
            label: link.label,
            onClick: () => {
              // oxlint-disable-next-line typescript/no-floating-promises -- Collections operations report failures in the notice and always resolve.
              void current?.dismiss();
              router.push(link.href);
            },
          }
        }
      />
      <StatusSnackbar
        id={status?.key}
        message={status ? (message ?? "") : ""}
        severity={status?.severity}
        onClose={() => void current?.dismiss()}
        horizontal="center"
      />
    </>
  );
}
