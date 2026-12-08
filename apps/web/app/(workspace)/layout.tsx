import type { ReactNode } from "react";
import { Workspace } from "../../shared/workspace/Workspace";
import { WorkspaceAccountControls } from "./WorkspaceAccountControls";
import { WorkspaceProviders } from "./WorkspaceProviders";
import { brand, navigation } from "./navigation";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProviders>
      <Workspace navigation={navigation} brand={brand} footer={<WorkspaceAccountControls />}>
        {children}
      </Workspace>
    </WorkspaceProviders>
  );
}
