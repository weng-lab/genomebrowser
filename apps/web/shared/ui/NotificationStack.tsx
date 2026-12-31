"use client";

import Close from "@mui/icons-material/Close";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import Portal from "@mui/material/Portal";
import { keyframes } from "@mui/material/styles";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./IconButton";
import { tokens } from "./tokens";

const Container = createContext<HTMLDivElement | null>(null);

/** One destination for notices from any panel, outside scrolling and clipped content. */
export function NotificationStack({ children }: { children: ReactNode }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <Container value={container}>
      {children}
      <Portal>
        <Box
          ref={setContainer}
          role="region"
          aria-label="Notifications"
          sx={{
            position: "fixed",
            zIndex: "snackbar",
            right: { xs: 8, sm: 24 },
            bottom: { xs: 8, sm: 24 },
            display: "flex",
            flexDirection: "column",
            gap: 1,
            width: 380,
            maxWidth: "calc(100% - 16px)",
            maxHeight: "calc(100dvh - 64px)",
            overflowY: "auto",
            pointerEvents: "none",
            p: 1,
            m: -1,
          }}
        />
      </Portal>
    </Container>
  );
}

const countdown = keyframes`
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
`;

type NotificationProps = {
  message: string;
  severity?: "info" | "error";
  actions?: ReactNode;
  /** Milliseconds. Use null for a decision that must stay available until resolved. */
  duration?: number | null;
  onClose?: () => void;
};

/** Key by event. The countdown itself dismisses the card so pause and expiry stay in sync. */
export function Notification({
  message,
  severity = "info",
  actions,
  duration = severity === "error" ? 8000 : 4000,
  onClose,
}: NotificationProps) {
  const container = useContext(Container);
  const [closed, setClosed] = useState(false);
  if (!container || closed) return null;
  const error = severity === "error";
  const Icon = error ? ErrorOutline : InfoOutlined;
  const color = error ? "error.main" : "primary.main";
  function dismiss() {
    setClosed(true);
    onClose?.();
  }
  return createPortal(
    <Box
      role={error ? "alert" : "status"}
      onKeyDown={(event) => {
        if (event.key === "Escape" && duration !== null) {
          event.stopPropagation();
          dismiss();
        }
      }}
      sx={{
        position: "relative",
        display: "flex",
        alignItems: "flex-start",
        gap: 1,
        flexShrink: 0,
        pointerEvents: "auto",
        overflow: "hidden",
        p: 1.5,
        bgcolor: "background.paper",
        color: "text.primary",
        border: 1,
        borderColor: "divider",
        borderRadius: tokens.radius.button,
        boxShadow: 2,
        typography: "body2",
        "&:hover > [data-countdown], &:has(:focus-visible) > [data-countdown]": {
          animationPlayState: "paused",
        },
      }}
    >
      <Icon fontSize="small" sx={{ color }} />
      <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {message}
        {actions && (
          <Box sx={{ display: "flex", flexWrap: "wrap", mt: 0.5, ml: -1.5 }}>{actions}</Box>
        )}
      </Box>
      {duration !== null && (
        <>
          <IconButton size="small" label="Dismiss notification" onClick={dismiss} sx={{ m: -0.5 }}>
            <Close fontSize="small" />
          </IconButton>
          <Box
            aria-hidden
            data-countdown=""
            onAnimationEnd={dismiss}
            sx={{
              position: "absolute",
              inset: "auto 0 0",
              height: 3,
              bgcolor: color,
              transformOrigin: "left",
              animation: `${countdown} ${duration}ms linear forwards`,
            }}
          />
        </>
      )}
    </Box>,
    container,
  );
}
