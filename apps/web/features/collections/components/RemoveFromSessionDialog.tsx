"use client";

import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import type { RemovePlan } from "../sessionTracks";

/**
 * Asks before removing more tracks than the rows chosen, such as every version the session shows
 * of a track. The Collections page and the Tracks panel ask the same.
 */
export function RemoveFromSessionDialog({
  open,
  plan,
  onConfirm,
  onClose,
}: {
  open: boolean;
  /** What removing would take. */
  plan: RemovePlan | undefined;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={`Remove ${plan?.tracks} tracks from the session?`}
      text={
        plan?.shown === 1
          ? `The session shows this file in ${plan.tracks} tracks, which may have different settings. All of them are removed. Undo puts them back.`
          : `The session shows the ${plan?.shown} tracks chosen in ${plan?.tracks} of its own, which may have different settings. All of them are removed. Undo puts them back.`
      }
      confirmLabel={`Remove ${plan?.tracks} tracks`}
      tone="danger"
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
