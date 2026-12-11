"use client";

import Settings from "@mui/icons-material/Settings";
import ViewStream from "@mui/icons-material/ViewStream";
import Box from "@mui/material/Box";
import type { TrackStoreInstance } from "@weng-lab/genomebrowser";
import { useEffect, useEffectEvent, type ReactNode } from "react";
import {
  useTrackSettingsContainer,
  type SettingsKind,
} from "../../../features/browser/trackSettingsContainers";
import { useCloseTab } from "../../../shared/workspace/panels/rightTabs";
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
      {(stores) => (
        <>
          <CloseWhenReplaced trackStore={stores.useTrackStore} trackSetId={trackSetId} />
          <Container kind="trackSet" id={trackSetId} />
        </>
      )}
    </BrowserToolTab>
  );
}

/**
 * Closes the tab once its set is gone, even if a new set takes its generated id in the same
 * update, so the tab never goes on to show and edit the new set. The page drops a tab whose
 * id a render sees missing, but one update can remove the set and group other tracks under
 * its id, as a change saved from another browser tab does. A set that keeps none of the
 * tracks it last had is taken to be a new one.
 */
function CloseWhenReplaced({
  trackStore,
  trackSetId,
}: {
  trackStore: TrackStoreInstance;
  trackSetId: string;
}) {
  const closeTab = useCloseTab();
  const close = useEffectEvent(closeTab);
  useEffect(() => {
    const find = () => trackStore.getState().trackSets.find(({ id }) => id === trackSetId);
    let members = new Set(find()?.trackIds);
    const check = () => {
      const trackSet = find();
      if (!trackSet || !trackSet.trackIds.some((id) => members.has(id))) {
        close();
        return;
      }
      members = new Set(trackSet.trackIds);
    };
    check();
    return trackStore.subscribe(check);
  }, [trackStore, trackSetId]);
  return null;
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
