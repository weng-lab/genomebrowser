import { useEffect, useEffectEvent } from "react";

/** Dismiss both visible and pending tooltips when a new interaction interrupts hover. */
export function useTooltipDismissal(dismiss: () => void) {
  const dismissCurrent = useEffectEvent(dismiss);
  useEffect(() => {
    const close = () => dismissCurrent();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("contextmenu", close, true);
    document.addEventListener("keydown", key);
    window.addEventListener("blur", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("contextmenu", close, true);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, []);
}
