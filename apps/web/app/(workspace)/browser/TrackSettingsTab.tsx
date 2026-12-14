"use client";

import Settings from "@mui/icons-material/Settings";
import ViewStream from "@mui/icons-material/ViewStream";
import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import { useTrackSettingsContainer } from "../../../features/browser/trackSettingsContainers";
import type { SettingsKind } from "../../../features/browser/trackSettingsContainers";
import { BrowserToolTab } from "./BrowserToolTab";

/**
 * The right panel tab for one track's settings. The browser renders them into it, so they keep
 * the browser's stores and data. They change the session, so they lock while the agent holds
 * control.
 */
export function TrackSettingsTab({ trackId }: { trackId: string }) {
  return (
    <BrowserToolTab changesSession>{() => <Container kind="track" id={trackId} />}</BrowserToolTab>
  );
}

/** The right panel tab for one track set's settings, which the browser renders into it too. */
export function TrackSetSettingsTab({ trackSetId }: { trackSetId: string }) {
  return (
    <BrowserToolTab changesSession>
      {() => <Container kind="trackSet" id={trackSetId} />}
    </BrowserToolTab>
  );
}

function Container({ kind, id }: { kind: SettingsKind; id: string }) {
  const container = useTrackSettingsContainer(kind, id);
  return <Box ref={container} />;
}

/**
 * A track settings tab's icon: a gear in the track's color, so open settings tabs are told
 * apart by their icons alone.
 */
export function TrackSettingsIcon({ color }: { color: string }) {
  return (
    <TabIconDisc color={color}>
      <Settings />
    </TabIconDisc>
  );
}

/** A track set settings tab's icon: stacked tracks, so it is told apart from a track's tab. */
export function TrackSetSettingsIcon() {
  return (
    <TabIconDisc color="primary.main">
      <ViewStream />
    </TabIconDisc>
  );
}

/** A light disc behind a tab's icon, which keeps any color visible on the navy tab strip. */
function TabIconDisc({ color, children }: { color: string; children: ReactNode }) {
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
      {children}
    </Box>
  );
}
