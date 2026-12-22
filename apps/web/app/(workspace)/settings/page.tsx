import { AgentPreferencesSetting } from "../../../features/agent/components/AgentPreferencesSetting";
import { AgentRemovalsSetting } from "../../../features/mcp/components/AgentRemovalsSetting";
import { RemoteControlSetting } from "../../../features/mcp/components/RemoteControlSetting";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";

export default function SettingsPage() {
  return (
    <WorkspacePage title="Settings">
      <RemoteControlSetting />
      <AgentRemovalsSetting />
      <AgentPreferencesSetting />
    </WorkspacePage>
  );
}
