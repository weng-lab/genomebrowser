"use client";

import { AccountControls } from "../../features/account/components/AccountControls";
import { useSession } from "../../features/sessions/SessionProvider";

/** Workspace sidebar account controls wired to close the open session before changing accounts. */
export function WorkspaceAccountControls() {
  const close = useSession((session) => session.close);
  return <AccountControls beforeAccountChange={close} />;
}
