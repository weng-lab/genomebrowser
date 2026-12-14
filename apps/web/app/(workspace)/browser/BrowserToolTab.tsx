"use client";

import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import { AgentControlBoundary } from "../../../features/mcp/components/AgentControlBoundary";
import { useSession } from "../../../features/sessions/SessionProvider";
import type { SessionStores } from "../../../features/browser/assemblies";

/**
 * The content of a browser tool's right panel tab: `children`, given the open session's
 * stores, padded and scrolling within the panel. The browser page offers tool tabs only while
 * a session is open and closes them when it changes, so one is open whenever they show.
 */
export function BrowserToolTab({
  changesSession = false,
  children,
}: {
  /**
   * The tool changes the session, so it locks with the browser while the agent holds control.
   * The right panel itself stays usable then, so Stop keeps working.
   */
  changesSession?: boolean;
  children: (stores: SessionStores) => ReactNode;
}) {
  const stores = useSession((session) => session.active?.stores);
  if (!stores) {
    return null;
  }
  const content = (
    <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>{children(stores)}</Box>
  );
  if (!changesSession) {
    return content;
  }
  return (
    <AgentControlBoundary sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {content}
    </AgentControlBoundary>
  );
}
