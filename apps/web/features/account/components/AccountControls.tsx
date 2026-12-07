"use client";

import { UserAvatar, useAuth, useClerk } from "@clerk/nextjs";
import LoginOutlined from "@mui/icons-material/LoginOutlined";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import IconButton from "@mui/material/IconButton";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Tooltip from "@mui/material/Tooltip";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { signInPath } from "../signIn";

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
    if (outcome === "unsaved") setUnsaved(() => change);
  }

  return (
    <>
      <ClerkControls leaving={leaving} leave={leave} />
      <Dialog open={unsaved !== undefined} onClose={() => setUnsaved(undefined)}>
        <DialogTitle>Changes not saved</DialogTitle>
        <DialogContent>
          <DialogContentText>
            The open session&apos;s latest changes could not be saved. Stay to keep them, or discard
            them and continue.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUnsaved(undefined)}>Stay</Button>
          <Button onClick={() => void leave(unsaved!)}>Try again</Button>
          <Button color="error" onClick={() => void leave(unsaved!, true)}>
            Discard changes
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

type LeaveProps = { leaving: boolean; leave: (change: Change) => Promise<void> };

function ClerkControls({ leaving, leave }: LeaveProps) {
  const { isSignedIn } = useAuth();
  const clerk = useClerk();
  if (!isSignedIn) {
    return (
      <Tooltip title="Sign in" placement="right">
        <IconButton component={Link} href={signInPath} aria-label="Sign in">
          <LoginOutlined />
        </IconButton>
      </Tooltip>
    );
  }
  // Clerk's user button signs out without asking the app, so the menu is the app's.
  return (
    <AccountMenu label="Account" title="Account" icon={<UserAvatar />}>
      {(dismiss) => [
        <MenuItem
          key="manage"
          disabled={leaving}
          onClick={() => {
            dismiss();
            // oxlint-disable-next-line typescript/no-floating-promises -- leave catches failures so it always resolves.
            void leave(() => clerk.openUserProfile());
          }}
        >
          Manage account
        </MenuItem>,
        <MenuItem
          key="sign-out"
          disabled={leaving}
          onClick={() => {
            dismiss();
            // oxlint-disable-next-line typescript/no-floating-promises -- leave catches failures so it always resolves.
            void leave(() => clerk.signOut());
          }}
        >
          Sign out
        </MenuItem>,
      ]}
    </AccountMenu>
  );
}

function AccountMenu({
  label,
  title,
  icon,
  children,
}: {
  label: string;
  title: string;
  icon: ReactNode;
  children: (dismiss: () => void) => ReactNode;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const dismiss = () => setAnchor(null);
  return (
    <>
      <Tooltip title={title} placement="right">
        <IconButton aria-label={label} onClick={(event) => setAnchor(event.currentTarget)}>
          {icon}
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={anchor !== null} onClose={dismiss}>
        {children(dismiss)}
      </Menu>
    </>
  );
}
