import type { ReactNode } from "react";
import { SaveStatus } from "../../features/sessions/components/SaveStatus";
import { SessionAlert } from "../../features/sessions/components/SessionAlert";
import { Workspace } from "../../shared/workspace/Workspace";
import { WorkspaceAccountControls } from "./WorkspaceAccountControls";
import { WorkspaceProviders } from "./WorkspaceProviders";
import { WorkspaceSessionSwitcher } from "./WorkspaceSessionSwitcher";
import { brand, navigation } from "./navigation";

/** Every page's frame. Each title row starts with the open session, which any page can switch. */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProviders>
      <Workspace
        navigation={navigation}
        brand={brand}
        footer={<WorkspaceAccountControls />}
        heading={<WorkspaceSessionSwitcher />}
        actions={<SaveStatus />}
        banner={<SessionAlert />}
      >
        {children}
      </Workspace>
    </WorkspaceProviders>
  );
}
