import Stack from "@mui/material/Stack";
import Divider from "@mui/material/Divider";
import Typography from "@mui/material/Typography";
import { AgentPreferencesSetting } from "../../../features/agent/components/AgentPreferencesSetting";
import { AgentRemovalsSetting } from "../../../features/mcp/components/AgentRemovalsSetting";
import { RemoteControlSetting } from "../../../features/mcp/components/RemoteControlSetting";
import { WorkspacePage } from "../../../shared/workspace/WorkspacePage";

export default function SettingsPage() {
  return (
    <WorkspacePage title="Settings">
      <Stack sx={{ maxWidth: 736, mx: "auto", px: 1, py: 2, gap: 3 }}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 600 }}>
          Account settings
        </Typography>
        <RemoteControlSetting />
        <Divider />
        <AgentRemovalsSetting />
        <Divider />
        <AgentPreferencesSetting />
      </Stack>
    </WorkspacePage>
  );
}
