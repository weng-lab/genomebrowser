import { useEffect, useRef, useState, type ReactElement } from "react";
import Tooltip, { type TooltipProps } from "@mui/material/Tooltip";
import { useTooltipDismissal } from "../tooltip/useTooltipDismissal";

/** Control hints stay dismissed after activation until a fresh hover or keyboard focus. */
export function ControlTooltip({
  title,
  disabled = false,
  placement,
  children,
}: {
  title: string;
  disabled?: boolean;
  placement?: TooltipProps["placement"];
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const dismissed = useRef(false);
  const anchor = useRef<Element | null>(null);
  const dismiss = () => {
    dismissed.current = true;
    setOpen(false);
  };
  useTooltipDismissal(dismiss);
  useEffect(() => {
    if (!open) return;
    const document = anchor.current?.ownerDocument;
    const leave = (event: PointerEvent) => {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) dismiss();
    };
    document?.addEventListener("pointermove", leave, true);
    return () => document?.removeEventListener("pointermove", leave, true);
  }, [open]);

  return (
    <Tooltip
      ref={anchor}
      // Keep this a node: it holds the label through the exit transition (blanking it would fade
      // out an empty box), and MUI copies only string titles onto the anchor's native `title`.
      // An empty label stays "" so MUI still refuses to open it.
      title={title ? <>{title}</> : ""}
      placement={placement}
      open={open && !disabled}
      onOpen={() => {
        if (!disabled && !dismissed.current) setOpen(true);
      }}
      onClose={() => setOpen(false)}
      describeChild
      disableInteractive
      disableTouchListener
      disableHoverListener={disabled}
      disableFocusListener={disabled}
      onPointerEnter={() => {
        dismissed.current = false;
      }}
      onPointerDownCapture={dismiss}
      onClickCapture={dismiss}
      onContextMenuCapture={dismiss}
      onKeyDownCapture={(event) => {
        if (
          event.key === "Enter" ||
          event.key === " " ||
          event.key === "ContextMenu" ||
          (event.shiftKey && event.key === "F10")
        )
          dismiss();
      }}
      onKeyUpCapture={(event) => {
        if (event.key === "Tab") {
          dismissed.current = false;
          if (!disabled) setOpen(true);
        }
      }}
    >
      {children}
    </Tooltip>
  );
}
