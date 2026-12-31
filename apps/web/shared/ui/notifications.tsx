"use client";

import Close from "@mui/icons-material/Close";
import ExpandMore from "@mui/icons-material/ExpandMore";
import ErrorOutline from "@mui/icons-material/ErrorOutline";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import Box from "@mui/material/Box";
import { keyframes, ThemeProvider } from "@mui/material/styles";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { NotificationPortal } from "./NotificationPortal";
import { theme } from "./theme";
import { IconButton } from "./IconButton";
import { tokens } from "./tokens";

type NotificationOptions = {
  /** User-facing text behind a collapsed disclosure. Line breaks are preserved. */
  details?: string;
};

type Notice = NotificationOptions & { id: number; severity: "info" | "error"; message: string };

function createNotifications(scope?: string | null) {
  const notices = createStore<Notice[]>(() => []);
  let nextId = 0;
  function dismiss(id: number) {
    notices.setState((current) => current.filter((item) => item.id !== id), true);
  }
  function show(severity: Notice["severity"], message: string, options?: NotificationOptions) {
    const id = nextId++;
    notices.setState(
      (current) => [...current, { id, severity, message, details: options?.details }],
      true,
    );
    return () => dismiss(id);
  }
  return {
    scope,
    notices,
    dismiss,
    notify: {
      info: (message: string, options?: NotificationOptions) => show("info", message, options),
      error: (message: string, options?: NotificationOptions) => show("error", message, options),
    },
  };
}

export type Notifications = ReturnType<typeof createNotifications>["notify"];
const NotificationsContext = createContext<Notifications | null>(null);

/** Call notify.info(message) or notify.error(message). Each returns a function to dismiss just that card. */
export function useNotifications(): Notifications {
  const notify = useContext(NotificationsContext);
  if (!notify) throw new Error("useNotifications requires a NotificationProvider");
  return notify;
}

const Container = createContext<HTMLDivElement | null>(null);

/** Account changes isolate pending callbacks and clear the stack without remounting the app. */
export function NotificationProvider({
  children,
  scope,
}: {
  children: ReactNode;
  scope?: string | null;
}) {
  const [service, setService] = useState(() => createNotifications(scope));
  if (service.scope !== scope) setService(createNotifications(scope));
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  return (
    <Container value={container}>
      <NotificationsContext value={service.notify}>{children}</NotificationsContext>
      <ThemeProvider theme={theme}>
        <Messages service={service} />
        <NotificationPortal>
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
        </NotificationPortal>
      </ThemeProvider>
    </Container>
  );
}

/** Only the stack subscribes. Reporting a message doesn't render the calling component. */
function Messages({ service }: { service: ReturnType<typeof createNotifications> }) {
  const notices = useStore(service.notices);
  return notices.map(({ id, ...notice }) => (
    <Notification key={id} {...notice} onClose={() => service.dismiss(id)} />
  ));
}

const countdown = keyframes`
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
`;

type NotificationProps = NotificationOptions & {
  message: string;
  /** Hide a pending decision during a retry, preserving whether it was minimized. */
  hidden?: boolean;
  severity?: "info" | "error";
  actions?: ReactNode;
  /** Milliseconds. Use null for a decision that must stay available until resolved. */
  duration?: number | null;
  onClose?: () => void;
};

/** Key by event. The countdown itself dismisses the card so pause and expiry stay in sync. */
export function Notification({
  message,
  hidden,
  details,
  severity = "info",
  actions,
  duration = severity === "error" ? 8000 : 4000,
  onClose,
}: NotificationProps) {
  const container = useContext(Container);
  const [state, setState] = useState<"open" | "minimized" | "closed">("open");
  if (hidden || !container || state === "closed") return null;
  const minimized = state === "minimized";
  const error = severity === "error";
  const Icon = error ? ErrorOutline : InfoOutlined;
  const color = error ? "error.main" : "primary.main";
  function dismiss() {
    setState("closed");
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
        alignSelf: minimized ? "flex-end" : "stretch",
        p: minimized ? 1 : 1.5,
        bgcolor: "background.paper",
        color: "text.primary",
        border: 1,
        borderColor: "divider",
        borderRadius: tokens.radius.button,
        boxShadow: 2,
        typography: "body2",
        "&:hover > [data-countdown], &:has(:focus-visible, details[open]) > [data-countdown]": {
          animationPlayState: "paused",
        },
      }}
    >
      {!minimized && <Icon fontSize="small" sx={{ color }} />}
      <Box hidden={minimized} sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {message}
        {details?.trim() && (
          <Box component="details" sx={{ mt: 0.5, "&[open] svg": { transform: "rotate(180deg)" } }}>
            <Box
              component="summary"
              sx={{
                display: "flex",
                alignItems: "center",
                width: "fit-content",
                cursor: "pointer",
                color: "primary.main",
                fontWeight: "fontWeightMedium",
                "&::-webkit-details-marker": { display: "none" },
              }}
            >
              Details <ExpandMore fontSize="small" />
            </Box>
            <Box
              sx={{
                mt: 0.5,
                maxHeight: "min(12em, 35dvh)",
                overflowY: "auto",
                whiteSpace: "pre-wrap",
                color: "text.secondary",
              }}
            >
              {details}
            </Box>
          </Box>
        )}
        {actions && (
          <Box sx={{ display: "flex", flexWrap: "wrap", mt: 0.5, ml: -1.5 }}>{actions}</Box>
        )}
      </Box>
      {duration === null ? (
        <IconButton
          size="small"
          label={minimized ? (error ? "Show error" : "Show information") : "Minimize notification"}
          aria-expanded={!minimized}
          onClick={() => setState(minimized ? "open" : "minimized")}
          sx={{ m: -0.5 }}
        >
          {minimized ? <Icon fontSize="small" sx={{ color }} /> : <ExpandMore fontSize="small" />}
        </IconButton>
      ) : (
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
