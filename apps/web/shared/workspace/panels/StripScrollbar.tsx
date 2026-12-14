import Box from "@mui/material/Box";
import { alpha } from "@mui/material/styles";
import type { Theme } from "@mui/material/styles";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent, RefObject } from "react";

type StripScrollbarProps = {
  /** The tab strip, whose `.MuiTabs-scroller` the bar follows and scrolls. */
  strip: RefObject<HTMLElement | null>;
  /** Whether the bar shows; it fades out when this turns false. */
  shown: boolean;
};

/** Where the thumb sits along the track, as fractions of the strip's width. */
type Thumb = { left: number; width: number };

/**
 * A thin scrollbar drawn over the bottom of a horizontal tab strip, so it takes no room and the
 * tabs do not move when it shows. It follows the strip's scroll position, and dragging the
 * thumb scrolls the strip. It shows only when the tabs overflow.
 */
export function StripScrollbar({ strip, shown }: StripScrollbarProps) {
  const [thumb, setThumb] = useState<Thumb>();
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; scrollLeft: number }>(undefined);

  useEffect(() => {
    const scroller = strip.current?.querySelector<HTMLElement>(".MuiTabs-scroller");
    if (!scroller) {
      return;
    }
    const update = () => {
      const { scrollLeft, scrollWidth, clientWidth } = scroller;
      setThumb(
        scrollWidth > clientWidth + 1
          ? { left: scrollLeft / scrollWidth, width: clientWidth / scrollWidth }
          : undefined,
      );
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    // The strip's width changes with the panel's, and its content's with the open tabs.
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    resize?.observe(scroller);
    const list = scroller.querySelector(".MuiTabs-list");
    if (list) {
      resize?.observe(list);
    }
    return () => {
      scroller.removeEventListener("scroll", update);
      resize?.disconnect();
    };
  }, [strip]);

  const scroller = () => strip.current?.querySelector<HTMLElement>(".MuiTabs-scroller");
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    const element = scroller();
    if (!element || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, scrollLeft: element.scrollLeft };
    setDragging(true);
  };
  const moveDrag = (event: PointerEvent<HTMLElement>) => {
    const element = scroller();
    if (!element || !drag.current) {
      return;
    }
    const ratio = element.scrollWidth / element.clientWidth;
    element.scrollLeft = drag.current.scrollLeft + (event.clientX - drag.current.x) * ratio;
  };
  const endDrag = () => {
    drag.current = undefined;
    setDragging(false);
  };

  if (!thumb) {
    return null;
  }
  const visible = shown || dragging;
  return (
    <Box
      aria-hidden
      data-strip-scrollbar=""
      sx={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 1,
        height: 4,
        zIndex: 2,
        opacity: visible ? 1 : 0,
        // Only the thumb takes the pointer, so a click on a tab's bottom edge reaches the tab.
        pointerEvents: "none",
        transition: (theme: Theme) =>
          theme.transitions.create("opacity", { duration: theme.transitions.duration.short }),
      }}
    >
      <Box
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: `${thumb.left * 100}%`,
          width: `${thumb.width * 100}%`,
          borderRadius: 2,
          cursor: "default",
          touchAction: "none",
          pointerEvents: visible ? "auto" : "none",
          bgcolor: ({ palette }: Theme) =>
            alpha(palette.primary.contrastText, dragging ? 0.6 : 0.4),
          "&:hover": {
            bgcolor: ({ palette }: Theme) => alpha(palette.primary.contrastText, 0.6),
          },
        }}
      />
    </Box>
  );
}
