"use client";

import { useId } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { InlineAlert } from "../../../shared/ui/InlineAlert";
import { StatusMessage } from "../../../shared/ui/StatusMessage";
import { SwitchField } from "../../../shared/ui/SwitchField";
import { useRemoteControl } from "../RemoteControlProvider";

const stateLabels = { off: "Off", connecting: "Connecting…", connected: "Connected" };
const preferenceLabels = {
  loading: "Loading…",
  saving: "Saving…",
  "signed-out": "Sign in to use remote control.",
  unavailable: "Unavailable",
};

/** Account preference controlling whether agents may control the open session. */
export function RemoteControlSetting() {
  const heading = useId();
  const description = useId();
  const { state, preference } = useRemoteControl();
  return (
    <Box component="section" aria-labelledby={heading} aria-describedby={description} sx={{ p: 1 }}>
      <Typography id={heading} variant="subtitle2" component="h2">
        Remote control
      </Typography>
      <SwitchField
        sx={{ my: 0.75 }}
        label="Allow agents to control my open session"
        checked={preference.enabled}
        disabled={preference.status !== "saved"}
        onChange={(checked) => preference.setEnabled(checked)}
      />
      <StatusMessage
        message={
          preference.status === "saved" ? stateLabels[state] : preferenceLabels[preference.status]
        }
      />
      <Typography id={description} variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
        Saved for your account. Browsing and saving sessions work either way.
      </Typography>
      {preference.error && (
        <InlineAlert
          severity="error"
          sx={{ mt: 1 }}
          actionLabel={preference.status === "unavailable" ? "Retry" : undefined}
          onAction={preference.status === "unavailable" ? preference.reload : undefined}
        >
          {preference.error}
        </InlineAlert>
      )}
    </Box>
  );
}
