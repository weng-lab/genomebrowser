import Box from "@mui/material/Box";
import { alpha, type Theme } from "@mui/material/styles";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { tokens } from "../../ui/tokens";
import { TITLE_BAR_HEIGHT } from "../frame/layout";
import { useTransitionEnabled } from "../useTransitionEnabled";

type ResizableProps = {
  id: string;
  /** Which edge of the workspace the panel is anchored to. The handle sits on the opposite edge. */
  side: "left" | "right";
  open: boolean;
  /** Owned by the caller so the width can outlive this panel, such as across page changes. */
  width: number;
  onWidthChange: (width: number) => void;
  /** Allow open/close transitions. Width changes and active dragging remain instant. */
  animate: boolean;
  /** Restored by double-clicking the handle. */
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  /** Accessible name for the resize handle. */
  resizeLabel: string;
  children: ReactNode;
};

type Drag = {
  pointerId: number;
  target: HTMLElement;
  startX: number;
  startWidth: number;
  pendingX: number;
  frame: number | null;
  bodyStyles: { property: string; value: string; priority: string }[];
};

const KEYBOARD_STEP = 16;

function endDrag(drag: RefObject<Drag | null>) {
  const active = drag.current;
  if (!active) return;
  // Clear first: releasing capture can synchronously dispatch lostpointercapture.
  drag.current = null;
  if (active.frame !== null) cancelAnimationFrame(active.frame);
  if (active.target.hasPointerCapture(active.pointerId)) {
    active.target.releasePointerCapture(active.pointerId);
  }
  for (const { property, value, priority } of active.bodyStyles) {
    if (value) document.body.style.setProperty(property, value, priority);
    else document.body.style.removeProperty(property);
  }
}

/**
 * A side panel the user can resize by dragging its interior edge or with the arrow keys
 * on that edge. Opening and closing animate its width when `animate` is set. A closed panel stays mounted so its
 * contents keep their state, but it is inert and hidden from assistive technology.
 */
export function Resizable({
  id,
  side,
  open,
  width,
  onWidthChange,
  animate,
  defaultWidth,
  minWidth,
  maxWidth,
  resizeLabel,
  children,
}: ResizableProps) {
  const [resizing, setResizing] = useState(false);
  const widthTransitionEnabled = useTransitionEnabled(width);
  const drag = useRef<Drag | null>(null);
  // Dragging toward the workspace center widens the panel.
  const direction = side === "left" ? 1 : -1;
  const clamp = (value: number) => Math.min(maxWidth, Math.max(minWidth, value));
  const setWidth = (value: number) => onWidthChange(clamp(value));

  const applyPendingWidth = () => {
    const active = drag.current;
    if (!active) return;
    setWidth(active.startWidth + (active.pendingX - active.startX) * direction);
  };

  // Window blur and unmount can interrupt a drag without a pointerup.
  useEffect(() => {
    const onBlur = () => {
      endDrag(drag);
      setResizing(false);
    };
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("blur", onBlur);
      endDrag(drag);
    };
  }, []);

  const stopDrag = () => {
    endDrag(drag);
    setResizing(false);
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      target: event.currentTarget,
      startX: event.clientX,
      startWidth: width,
      pendingX: event.clientX,
      frame: null,
      bodyStyles: ["cursor", "user-select"].map((property) => ({
        property,
        value: document.body.style.getPropertyValue(property),
        priority: document.body.style.getPropertyPriority(property),
      })),
    };
    // Keep the resize cursor and prevent text selection while the pointer leaves the handle.
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    setResizing(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.pendingX = event.clientX;
    // Resize at most once per frame; the browser re-renders on every width change.
    if (active.frame !== null) return;
    active.frame = requestAnimationFrame(() => {
      active.frame = null;
      applyPendingWidth();
    });
  };

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.pendingX = event.clientX;
    applyPendingWidth();
    stopDrag();
  };

  const onPointerInterrupted = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.pointerId === event.pointerId) stopDrag();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const keyDirection = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (keyDirection !== undefined) {
      event.preventDefault();
      setWidth(width + keyDirection * direction * KEYBOARD_STEP);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setWidth(event.key === "Home" ? minWidth : maxWidth);
    }
  };

  const panelWidth = clamp(width);

  return (
    <Box
      id={id}
      inert={!open}
      aria-hidden={!open}
      sx={(theme) => {
        const { duration, easing } = theme.transitions;
        return {
          position: "relative",
          flexShrink: 0,
          width: open ? panelWidth : 0,
          visibility: open ? "visible" : "hidden",
          // Visibility flips immediately on open and after the width animation on close.
          transition:
            !animate || !widthTransitionEnabled || resizing
              ? "none"
              : `width ${duration.shorter}ms ${easing.easeInOut}, visibility 0ms linear ${open ? 0 : duration.shorter}ms`,
          "@media (prefers-reduced-motion: reduce)": { transition: "none" },
        };
      }}
    >
      {/* Clips the full-width contents while the panel animates, so they slide instead of reflowing. */}
      <Box
        sx={{
          display: "flex",
          justifyContent: side === "left" ? "flex-end" : "flex-start",
          height: "100%",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
            width: panelWidth,
            minHeight: 0,
            [side === "left" ? "borderRight" : "borderLeft"]: 1,
            // Through the top bar, the border takes the bar's border color, so the bar reads as one.
            borderImage: ({ palette }: Theme) =>
              `${barThenBelow(tokens.color.titleBarBorder, palette.divider)} 1`,
          }}
        >
          {children}
        </Box>
      </Box>
      <Box
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
        aria-controls={id}
        aria-valuenow={panelWidth}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerInterrupted}
        onLostPointerCapture={onPointerInterrupted}
        onDoubleClick={() => setWidth(defaultWidth)}
        onKeyDown={onKeyDown}
        sx={{
          position: "absolute",
          top: 0,
          bottom: 0,
          // An 8px hit area centered on the panel border.
          [side === "left" ? "right" : "left"]: -4,
          width: 8,
          zIndex: 1,
          cursor: "col-resize",
          touchAction: "none",
          outline: "none",
          // The line shows on hover and focus, and strengthens while dragging. Through the top
          // bar it is light, so it shows on the navy.
          "&::after": {
            content: '""',
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 3,
            width: 2,
            opacity: 0,
            transition: "opacity 150ms",
            backgroundImage: ({ palette }: Theme) =>
              barThenBelow(alpha(palette.primary.contrastText, 0.48), palette.divider),
          },
          "&:hover::after, &:focus-visible::after": { opacity: 1 },
          "&:active::after": {
            opacity: 1,
            backgroundImage: ({ palette }: Theme) =>
              barThenBelow(palette.secondary.light, palette.primary.main),
          },
        }}
      />
    </Box>
  );
}

/** A vertical gradient: `bar` through the top bar, and `below` under it. */
function barThenBelow(bar: string, below: string) {
  return `linear-gradient(${bar} ${TITLE_BAR_HEIGHT}px, ${below} ${TITLE_BAR_HEIGHT}px)`;
}
