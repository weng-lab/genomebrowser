"use client";

import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import type { RemovePlan } from "../sessionTracks";

/**
 * Asks before removing files the session shows in several tracks, which may have different
 * settings, as removing takes them all. The Collections page and the Tracks panel ask the same.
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
        plan?.files === 1
          ? `The session shows this file in ${plan.tracks} tracks, which may have different settings. All of them are removed. Undo puts them back at the bottom.`
          : `The session shows these ${plan?.files} files in ${plan?.tracks} tracks, some in more than one. All of them are removed. Undo puts them back at the bottom.`
      }
      confirmLabel={`Remove ${plan?.tracks} tracks`}
      tone="danger"
      onConfirm={onConfirm}
      onClose={onClose}
    />
  );
}
