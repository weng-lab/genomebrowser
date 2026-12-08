"use client";

import Settings from "@mui/icons-material/Settings";
import Box from "@mui/material/Box";
import { useTrackSettingsContainer } from "../../../features/browser/trackSettingsContainers";
import { BrowserToolTab } from "./BrowserToolTab";

/**
 * The right panel tab for one track's settings. The browser renders them into it, so they keep
 * the browser's stores and data. They change the session, so they lock while the agent holds
 * control.
 */
export function TrackSettingsTab({ trackId }: { trackId: string }) {
  return <BrowserToolTab changesSession>{() => <Container trackId={trackId} />}</BrowserToolTab>;
}

function Container({ trackId }: { trackId: string }) {
  const container = useTrackSettingsContainer(trackId);
  return <Box ref={container} />;
}

/**
 * A settings tab's icon: a gear in the track's color, so open settings tabs are told apart by
 * their icons alone. A light disc keeps any track color visible on the navy tab strip.
 */
export function TrackSettingsIcon({ color }: { color: string }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 22,
        height: 22,
        borderRadius: "50%",
        bgcolor: "background.paper",
        color,
      }}
    >
      <Settings />
    </Box>
  );
}
