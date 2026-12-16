"use client";

import { useRouter } from "next/navigation";
import { browserPanels } from "../../features/browser/panels";
import { SessionSwitcher } from "../../features/sessions/components/SessionSwitcher";
import { routeMatch } from "../../shared/workspace/navigation";
import { usePanelState } from "../../shared/workspace/panels/panelState";

/**
 * The open session's name and menu, at the start of every page's title row. The menu's All
 * sessions shows the browser's Sessions panel, going to the browser from other pages, as the side
 * bar's Sessions entry does.
 */
export function WorkspaceSessionSwitcher() {
  const showLeft = usePanelState((state) => state.showLeft);
  const router = useRouter();
  return (
    <SessionSwitcher
      onAllSessions={() => {
        showLeft(browserPanels.sessions);
        if (!routeMatch("/browser", window.location.pathname)) {
          router.push("/browser");
        }
      }}
    />
  );
}
