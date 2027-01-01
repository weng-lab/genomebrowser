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

/** Account preference controlling whether agents may control this account’s sessions. */
export function RemoteControlSetting() {
  const heading = useId();
  const description = useId();
  const { state, preference } = useRemoteControl();
  return (
    <Box component="section" aria-labelledby={heading} aria-describedby={description}>
      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1.5 }}>
        <Typography id={heading} variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
          Remote control
        </Typography>
        <StatusMessage
          message={
            preference.status === "saved" ? stateLabels[state] : preferenceLabels[preference.status]
          }
        />
      </Box>
      <SwitchField
        sx={{ mt: 1.25, mr: 0 }}
        label="Allow agents to control my sessions"
        describedBy={description}
        checked={preference.enabled}
        disabled={preference.status !== "saved"}
        onChange={(checked) => preference.setEnabled(checked)}
      />
      <Typography id={description} variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>
        Turning this off blocks AI Assist and other agents from acting in any session. You can still
        browse and save.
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
