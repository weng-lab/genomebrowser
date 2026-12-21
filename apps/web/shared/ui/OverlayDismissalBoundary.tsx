"use client";

import { createContext, useContext, useEffect, useEffectEvent, type ReactNode } from "react";

const OverlayDismissalContext = createContext(false);

function blurInertFocus() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active.closest("[inert]")) active.blur();
}

/**
 * Companion to an `inert` container: signals portaled `shared/ui` overlays inside this subtree
 * to close when `dismiss` becomes true and remain closed while it stays true. Nested boundaries
 * combine with OR so an inner unlocked boundary cannot override an outer locked one.
 */
export function OverlayDismissalBoundary({
  dismiss,
  children,
}: {
  dismiss: boolean;
  children: ReactNode;
}) {
  const parent = useContext(OverlayDismissalContext);
  const effectiveDismiss = parent || dismiss;
  // MUI's FocusTrap captures `disableRestoreFocus` on open, so closing an already-open overlay
  // can still call `.focus()` on an opener inside the `inert` box (observable in jsdom and
  // older engines). Blur any focus left inside an `inert` ancestor once dismissal commits.
  useEffect(() => {
    if (effectiveDismiss) blurInertFocus();
  }, [effectiveDismiss]);
  return <OverlayDismissalContext value={effectiveDismiss}>{children}</OverlayDismissalContext>;
}

/** Whether an ancestor `OverlayDismissalBoundary` is currently dismissing overlays. */
export function useOverlayDismissed(): boolean {
  return useContext(OverlayDismissalContext);
}

/**
 * Invokes `onDismiss` whenever `open` is true inside an active `OverlayDismissalBoundary`,
 * syncing externally-owned open state back to closed so overlays do not reopen on release.
 */
export function useDismissOverlay(open: boolean, onDismiss: () => void): boolean {
  const dismissed = useOverlayDismissed();
  const dismiss = useEffectEvent(onDismiss);
  useEffect(() => {
    if (!dismissed || !open) return;
    blurInertFocus();
    dismiss();
  }, [dismissed, open]);
  return dismissed;
}
