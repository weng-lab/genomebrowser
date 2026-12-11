"use client";

import AutoAwesome from "@mui/icons-material/AutoAwesome";
import { useState, type ReactNode } from "react";
import { AgentPanel } from "../../../features/agent/components/AgentPanel";
import { supportedAssemblies } from "../../../features/browser/assemblies";
import { browserPanels, browserTabs } from "../../../features/browser/panels";
import { CollectionsNotice } from "../../../features/collections/components/CollectionsNotice";
import { CollectionTracksPanel } from "../../../features/collections/components/CollectionTracksPanel";
import { CollectionsScope } from "../../../features/collections/CollectionsProvider";
import { SaveStatus } from "../../../features/sessions/components/SaveStatus";
import { SessionsPanel } from "../../../features/sessions/components/SessionsPanel";
import { SessionSwitcher } from "../../../features/sessions/components/SessionSwitcher";
import { useSession } from "../../../features/sessions/SessionProvider";
import { usePanelState } from "../../../shared/workspace/panels/panelState";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";
import { BrowserTools } from "./BrowserTools";

/**
 * The browser's frame around `children`, the browser route's page. The browser layout
 * renders it, so the session switcher and its menu stay open while the URL moves
 * between sessions, such as when the open session is deleted. The left panel shows either
 * the browser's tools, named for the side bar's Browser entry: the open session's card, then
 * saved regions; every saved session, which the session menu's All sessions also shows; or
 * tracks to add from collections, which shows the collections of the open session's assembly.
 * The menu's New session shows sessions with the New session form open.
 */
export function BrowserPage({ children }: { children: ReactNode }) {
  const showLeft = usePanelState((state) => state.showLeft);
  const [creating, setCreating] = useState(false);
  const showSessions = () => showLeft(browserPanels.sessions);
  const assembly =
    useSession(({ active }) => active?.stores.useBrowserStore.getState().assembly.id) ??
    supportedAssemblies[0].id;
  return (
    <CollectionsScope assembly={assembly}>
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
          {
            id: browserPanels.tracks,
            title: "Tracks",
            children: <SessionTracksPanel />,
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
      <CollectionsNotice />
    </CollectionsScope>
  );
}

/**
 * The Tracks panel for the open session's tracks. It reads the session itself, so switching
 * sessions re-renders the panel rather than the whole frame.
 */
function SessionTracksPanel() {
  const trackStore = useSession(({ active }) => active?.stores.useTrackStore);
  return <CollectionTracksPanel trackStore={trackStore} />;
}
