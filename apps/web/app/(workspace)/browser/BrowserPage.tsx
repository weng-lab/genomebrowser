"use client";

import AutoAwesome from "@mui/icons-material/AutoAwesome";
import { useState, type ReactNode } from "react";
import { AgentPanel } from "../../../features/agent/components/AgentPanel";
import { browserPanels, browserTabs } from "../../../features/browser/panels";
import { SaveStatus } from "../../../features/sessions/components/SaveStatus";
import { SessionsPanel } from "../../../features/sessions/components/SessionsPanel";
import { SessionSwitcher } from "../../../features/sessions/components/SessionSwitcher";
import { usePanelState } from "../../../shared/workspace/panels/panelState";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";
import { BrowserTools } from "./BrowserTools";

/**
 * The browser's frame around `children`, the browser route's page. The browser layout
 * renders it, so the session switcher and its menu stay open while the URL moves
 * between sessions, such as when the open session is deleted. The left panel shows either
 * the browser's tools, named for the side bar's Browser entry: the open session's card, then
 * saved regions; or every saved session, which the session menu's All sessions also shows.
 * The menu's New session shows them with the New session form open.
 */
export function BrowserPage({ children }: { children: ReactNode }) {
  const showLeft = usePanelState((state) => state.showLeft);
  const [creating, setCreating] = useState(false);
  const showSessions = () => showLeft(browserPanels.sessions);
  return (
    <WorkspacePage
      title="Browser"
      heading={
        <SessionSwitcher
          onAllSessions={showSessions}
          onNewSession={() => {
            showSessions();
            setCreating(true);
          }}
        />
      }
      actions={<SaveStatus />}
      left={[
        { id: browserPanels.tools, title: "Genome Browser", children: <BrowserTools /> },
        {
          id: browserPanels.sessions,
          title: "Sessions",
          children: <SessionsPanel creating={creating} onCreatingChange={setCreating} />,
        },
      ]}
      right={[
        {
          id: browserTabs.assist,
          title: "AI Assist",
          icon: <AutoAwesome />,
          children: <AgentPanel />,
        },
      ]}
    >
      {children}
    </WorkspacePage>
  );
}
