import { useEffect, useEffectEvent } from "react";
import { useTooltipStore } from "../state/browserContextState";

/** Bind interruption events once for all tooltips within a browser. */
export function connectTooltipDismissal(dismiss: () => void) {
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      dismiss();
    }
  };
  document.addEventListener("pointerdown", dismiss, true);
  document.addEventListener("contextmenu", dismiss, true);
  document.addEventListener("keydown", key);
  window.addEventListener("blur", dismiss);
  window.addEventListener("scroll", dismiss, true);
  window.addEventListener("resize", dismiss);
  return () => {
    document.removeEventListener("pointerdown", dismiss, true);
    document.removeEventListener("contextmenu", dismiss, true);
    document.removeEventListener("keydown", key);
    window.removeEventListener("blur", dismiss);
    window.removeEventListener("scroll", dismiss, true);
    window.removeEventListener("resize", dismiss);
  };
}

/** Dismiss both visible and queued tooltips when an interaction interrupts hover. */
export function useTooltipDismissal(dismiss: () => void) {
  const registerDismissal = useTooltipStore((state) => state.registerDismissal);
  const dismissCurrent = useEffectEvent(dismiss);
  useEffect(() => registerDismissal(() => dismissCurrent()), [registerDismissal]);
}
