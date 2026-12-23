"use client";

import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import type { RemovePlan } from "../sessionTracks";

/**
 * Asks before removing several tracks for one row, such as every version the session shows of a
 * track. The Collections page and the Tracks panel ask the same.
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
          : `The session shows some of the tracks chosen in several of its own, which may have different settings. In all, ${plan?.tracks} tracks are removed. Undo puts them back.`
      }
      confirmLabel={`Remove ${plan?.tracks} tracks`}
      tone="danger"
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
