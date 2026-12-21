"use client";

import CloseIcon from "@mui/icons-material/Close";
import Dialog, { type DialogProps } from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import type { SxProps, Theme } from "@mui/material/styles";
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { IconButton } from "./IconButton";
import { useDismissOverlay } from "./OverlayDismissalBoundary";
import { dialogActionsSx, dialogFieldsSx, tokens } from "./tokens";

export type ModalDialogProps = {
  open: boolean;
  onClose: () => void;
  /** Runs after the exit transition finishes (useful for releasing object URLs or drafts). */
  onExited?: () => void;
  maxWidth?: DialogProps["maxWidth"];
  fullWidth?: boolean;
  /**
   * Optional title rendered by the shell. Omit when the child itself renders the dialog's
   * form header and actions (such as `DialogForm`), so the child unmounts cleanly on close.
   */
  title?: ReactNode;
  /** Optional explicit ID for the dialog title (`aria-labelledby`). Defaults to a generated ID. */
  titleId?: string;
  /** `primary` renders a navy header bar with a close icon button (for media/preview dialogs). */
  headerTone?: "default" | "primary";
  /** Accessible name for the header close button when `headerTone="primary"`. */
  closeLabel?: string;
  /** Footer buttons when using the shell directly (with `title`). */
  actions?: ReactNode;
  /** Uses stacked field spacing (`dialogFieldsSx`) on the content body when `title` is set. */
  stackedContent?: boolean;
  contentSx?: SxProps<Theme>;
  children: ReactNode;
};

/** Whether the form inside a `ModalDialog` is busy, which `useDialogBusy` sets. */
const DialogBusyContext = createContext<((busy: boolean) => void) | undefined>(undefined);

/**
 * Keeps the `ModalDialog` around the caller open while `busy`: Escape, backdrop clicks, and
 * `OverlayDismissalBoundary` leave it as it is, as while a save that can't be called back is
 * in flight. `DialogForm` uses it while submitting.
 */
export function useDialogBusy(busy: boolean) {
  const setBusy = useContext(DialogBusyContext);
  useEffect(() => {
    if (!setBusy) return;
    setBusy(busy);
    return () => {
      setBusy(false);
    };
  }, [setBusy, busy]);
}

/**
 * Standard title, stacked content, and action row rendered inside a `ModalDialog` when the
 * dialog's inner body owns its own state and must unmount cleanly on close (such as
 * `AddTracksDialog`). For forms, prefer `DialogForm`.
 */
export function ModalDialogLayout({
  title,
  actions,
  contentSx,
  children,
}: {
  title: ReactNode;
  actions?: ReactNode;
  contentSx?: SxProps<Theme>;
  children: ReactNode;
}) {
  return (
    <>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent
        sx={[
          dialogFieldsSx,
          ...(Array.isArray(contentSx) ? contentSx : contentSx ? [contentSx] : []),
        ]}
      >
        {children}
      </DialogContent>
      {actions && (
        <DialogActions disableSpacing sx={dialogActionsSx}>
          {actions}
        </DialogActions>
      )}
    </>
  );
}

const primaryHeaderSx = {
  alignItems: "center",
  bgcolor: "primary.dark",
  color: "primary.contrastText",
  display: "flex",
  fontWeight: 700,
  justifyContent: "space-between",
  py: 1.25,
  pr: 1,
} as const;

function TitledDialogBody({
  title,
  titleId,
  primaryHeader,
  closeLabel,
  onClose,
  stackedContent,
  contentSx,
  actions,
  children,
}: {
  title: ReactNode;
  titleId: string;
  primaryHeader: boolean;
  closeLabel: string;
  onClose: () => void;
  stackedContent: boolean;
  contentSx?: SxProps<Theme>;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <DialogTitle id={titleId} sx={primaryHeader ? primaryHeaderSx : undefined}>
        {title}
        {primaryHeader && (
          <IconButton label={closeLabel} tone="onPrimary" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        )}
      </DialogTitle>
      <DialogContent
        sx={[
          ...(stackedContent ? [dialogFieldsSx] : []),
          ...(Array.isArray(contentSx) ? contentSx : contentSx ? [contentSx] : []),
        ]}
      >
        {children}
      </DialogContent>
      {actions && (
        <DialogActions disableSpacing sx={dialogActionsSx}>
          {actions}
        </DialogActions>
      )}
    </>
  );
}

/**
 * The shared modal dialog shell: rounded surface (`tokens.radius.overlay`), consistent title,
 * content, and footer spacing.
 * Prefer `ConfirmDialog` for confirmations and `DialogForm` (inside `ModalDialog`) for modal
 * forms; use `ModalDialog` directly for multi-step or preview dialogs like Add tracks or
 * Exported image.
 */
export function ModalDialog({
  open,
  onClose,
  onExited,
  maxWidth = "xs",
  fullWidth = true,
  title,
  titleId: explicitTitleId,
  headerTone = "default",
  closeLabel = "Close dialog",
  actions,
  stackedContent = false,
  contentSx,
  children,
}: ModalDialogProps) {
  const generatedTitleId = useId();
  const titleId = explicitTitleId ?? generatedTitleId;
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (!busy) onClose();
  };
  const dismissed = useDismissOverlay(open && !busy, close);
  const dismissNow = dismissed && !busy;

  return (
    <Dialog
      open={open && !dismissNow}
      onClose={close}
      disableRestoreFocus={dismissNow}
      maxWidth={maxWidth}
      fullWidth={fullWidth}
      aria-labelledby={title ? titleId : undefined}
      slotProps={{
        paper: { inert: dismissNow, sx: { borderRadius: tokens.radius.overlay } },
        ...(onExited ? { transition: { onExited } } : {}),
      }}
    >
      <DialogBusyContext value={setBusy}>
        {title ? (
          <TitledDialogBody
            title={title}
            titleId={titleId}
            primaryHeader={headerTone === "primary"}
            closeLabel={closeLabel}
            onClose={close}
            stackedContent={stackedContent}
            contentSx={contentSx}
            actions={actions}
          >
            {children}
          </TitledDialogBody>
        ) : (
          children
        )}
      </DialogBusyContext>
    </Dialog>
  );
}
