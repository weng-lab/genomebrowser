"use client";

import Box from "@mui/material/Box";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { AgentControlBoundary } from "../../../features/agent/components/AgentControlBoundary";
import { useAgentControl } from "../../../features/agent/RemoteControlProvider";
import { RegionsPanel } from "../../../features/browser/regions/components/RegionsPanel";
import { CurrentSessionCard } from "../../../features/sessions/components/CurrentSessionCard";
import { useSession } from "../../../features/sessions/SessionProvider";

/** The browser's left panel: the open session's card, then its saved regions. */
export function BrowserTools() {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}>
      <Box sx={{ px: 1.5, pt: 1.5 }}>
        <CurrentSessionCard />
        <Divider sx={{ mt: 1.5 }} />
      </Box>
      {/* Saved regions change the session, so they wait while the agent has control. */}
      <AgentControlBoundary
        sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}
      >
        <HeldRegions />
      </AgentControlBoundary>
    </Box>
  );
}

/**
 * The saved regions, started afresh when the agent takes control or the session
 * changes, so a menu or dialog the user had open, which renders outside the inert
 * panel, closes.
 */
function HeldRegions() {
  const { held } = useAgentControl();
  const id = useSession((session) => session.active?.id);
  const stores = useSession((session) => session.active?.stores);
  if (!stores) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ p: 1.5 }}>
        Open a session to save regions.
      </Typography>
    );
  }
  return (
    <RegionsPanel
      key={`${id ?? ""}:${held ? "held" : "free"}`}
      browserStore={stores.useBrowserStore}
      regionGroupStore={stores.useRegionGroupStore}
    />
  );
}
