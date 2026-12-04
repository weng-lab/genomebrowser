"use client";

import AutoAwesome from "@mui/icons-material/AutoAwesome";
import Download from "@mui/icons-material/Download";
import Sort from "@mui/icons-material/Sort";
import { useState, type ReactNode } from "react";
import { usePanelState } from "../../../shared/workspace/panels/panelState";
import type { WorkspaceTab } from "../../../shared/workspace/types";
import { WorkspacePage, type WorkspacePageProps } from "../../../shared/workspace/WorkspacePage";
import { AgentControlBoundary } from "../../agent/components/AgentControlBoundary";
import { AgentPanel } from "../../agent/components/AgentPanel";
import { SaveStatus } from "../../sessions/components/SaveStatus";
import { SessionsPanel } from "../../sessions/components/SessionsPanel";
import { SessionSwitcher } from "../../sessions/components/SessionSwitcher";
import { useSession } from "../../sessions/SessionProvider";
import { browserPanels, browserTabs } from "../panels";
import { BrowserTools } from "./BrowserTools";
import { DownloadImageTab } from "./DownloadImageTab";
import { SortTracksTab } from "./SortTracksTab";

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
    <SessionWorkspacePage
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
      tools={[
        {
          id: browserTabs.downloadImage,
          title: "Download image",
          icon: <Download />,
          children: <DownloadImageTab />,
        },
        changesSession({
          id: browserTabs.sortTracks,
          title: "Sort tracks",
          icon: <Sort />,
          children: <SortTracksTab />,
        }),
      ]}
    >
      {children}
    </SessionWorkspacePage>
  );
}

/**
 * The page's frame, with right panel tabs that belong to the open session: switching sessions
 * closes every tab but AI Assist and forgets what the tool tabs remembered. Reading the session
 * here, not in `BrowserPage`, keeps the page's heading and panels from rendering again when the
 * session changes.
 */
function SessionWorkspacePage({
  right = [],
  tools,
  ...props
}: Omit<WorkspacePageProps, "rightScope"> & {
  /** Tabs for tools that work on the open session, so the page offers them only while one is. */
  tools: readonly WorkspaceTab[];
}) {
  const sessionId = useSession((session) => session.active?.id);
  return (
    <WorkspacePage
      {...props}
      right={sessionId === undefined ? right : [...right, ...tools]}
      rightScope={sessionId}
    />
  );
}

/**
 * A tab whose tool changes the session. The right panel stays usable while the agent holds
 * control, so Stop keeps working; this tab instead locks like the browser and its toolbar.
 */
function changesSession(tab: WorkspaceTab): WorkspaceTab {
  return {
    ...tab,
    children: (
      <AgentControlBoundary
        sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
      >
        {tab.children}
      </AgentControlBoundary>
    ),
  };
}
