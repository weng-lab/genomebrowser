"use client";

import { UserAvatar, useAuth, useClerk } from "@clerk/nextjs";
import LoginOutlined from "@mui/icons-material/LoginOutlined";
import Link from "next/link";
import { useState } from "react";
import { ActionMenu, MenuAction } from "../../../shared/ui/ActionMenu";
import { ConfirmDialog } from "../../../shared/ui/ConfirmDialog";
import { IconButton } from "../../../shared/ui/IconButton";
import { signInPath } from "../signIn";
import { defined } from "../../../platform/invariants";

type Change = () => void | Promise<void>;

export type AccountChangeOutcome = "closed" | "unsaved" | "failed";

export type AccountControlsProps = {
  /**
   * Runs before signing out or opening account management so the host can save
   * or discard open work first. Return `"unsaved"` to pause the change and ask
   * whether to stay, retry, or discard.
   */
  beforeAccountChange?: (options: {
    discard: boolean;
    next: () => void | Promise<void>;
  }) => Promise<AccountChangeOutcome>;
};

/**
 * Account actions in the sidebar. Signing out or managing the account first
 * runs `beforeAccountChange` (if provided) so open edits can be saved. If they
 * cannot be saved, the user stays, tries again, or discards them before the
 * account changes.
 */
export function AccountControls({ beforeAccountChange }: AccountControlsProps = {}) {
  const [leaving, setLeaving] = useState(false);
  const [unsaved, setUnsaved] = useState<Change>();

  async function leave(change: Change, discard = false) {
    setUnsaved(undefined);
    setLeaving(true);
    let outcome: AccountChangeOutcome = "failed";
    try {
      if (beforeAccountChange) {
        outcome = await beforeAccountChange({ discard, next: change });
      } else {
        await change();
        outcome = "closed";
      }
    } catch {
      outcome = "failed";
    } finally {
      setLeaving(false);
    }
    if (outcome === "unsaved") {
      setUnsaved(() => change);
    }
  }

  return (
    <>
      <ClerkControls leaving={leaving} leave={leave} />
      <ConfirmDialog
        open={unsaved !== undefined}
        title="Changes not saved"
        text="The open session's latest changes could not be saved. Stay to keep them, or discard them and continue."
        cancelLabel="Stay"
        secondaryAction={{ label: "Try again", onClick: () => void leave(defined(unsaved)) }}
        confirmLabel="Discard changes"
        tone="danger"
        onConfirm={() => void leave(defined(unsaved), true)}
        onClose={() => setUnsaved(undefined)}
      />
    </>
  );
}

type LeaveProps = { leaving: boolean; leave: (change: Change) => Promise<void> };

function ClerkControls({ leaving, leave }: LeaveProps) {
  const { isSignedIn } = useAuth();
  const clerk = useClerk();
  if (!isSignedIn) {
    return (
      <IconButton
        component={Link}
        href={signInPath}
        label="Sign in"
        tooltip
        tooltipPlacement="right"
      >
        <LoginOutlined />
      </IconButton>
    );
  }
  // Clerk's user button signs out without asking the app, so the menu is the app's.
  return (
    <ActionMenu
      label="Account"
      trigger={({ open, controls, onClick }) => (
        <IconButton
          label="Account"
          tooltip
          tooltipPlacement="right"
          aria-haspopup="menu"
          aria-controls={controls}
          aria-expanded={open ? "true" : undefined}
          onClick={onClick}
        >
          <UserAvatar />
        </IconButton>
      )}
    >
      <MenuAction
        label="Manage account"
        disabled={leaving}
        onClick={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- leave catches failures so it always resolves.
          void leave(() => clerk.openUserProfile());
        }}
      />
      <MenuAction
        label="Sign out"
        disabled={leaving}
        onClick={() => {
          // oxlint-disable-next-line typescript/no-floating-promises -- leave catches failures so it always resolves.
          void leave(() => clerk.signOut());
        }}
      />
    </ActionMenu>
  );
}
