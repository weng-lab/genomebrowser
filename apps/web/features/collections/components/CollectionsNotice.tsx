"use client";

import { useRouter } from "next/navigation";
import { UndoSnackbar } from "../../../shared/ui/UndoSnackbar";
import { useCollectionNotice } from "../CollectionsProvider";

/** Each assembly keeps its latest Undo offer. Following its link ends the offer. */
export function CollectionsNotice() {
  const notice = useCollectionNotice();
  const router = useRouter();
  if (!notice) return null;
  const { link, undo, dismiss } = notice;
  return (
    <UndoSnackbar
      id={notice.key}
      message={notice.message}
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
  );
}
