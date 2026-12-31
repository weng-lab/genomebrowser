"use client";

import AutoAwesome from "@mui/icons-material/AutoAwesome";
import Download from "@mui/icons-material/Download";
import Layers from "@mui/icons-material/Layers";
import type { AnyTrackInstance, TrackStore } from "@weng-lab/genomebrowser";
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { AgentPanel } from "../../../features/agent/components/AgentPanel";
import { supportedAssemblies } from "../../../features/browser/assemblyDefinitions";
import {
  browserPanels,
  browserTabs,
  featureDetailsTabTrack,
  trackSetSettingsTabSet,
  trackSettingsTabTrack,
} from "../../../features/browser/panels";
import { BrowserTabContainersProvider } from "../../../features/browser/browserTabContainers";
import { CollectionsNotice } from "../../../features/collections/components/CollectionsNotice";
import { CollectionTracksPanel } from "../../../features/collections/components/CollectionTracksPanel";
import { CollectionsScope } from "../../../features/collections/CollectionsProvider";
import { AgentControlBoundary } from "../../../features/mcp/components/AgentControlBoundary";
import { useAgentControl } from "../../../features/mcp/RemoteControlProvider";
import { SessionsPanel } from "../../../features/sessions/components/SessionsPanel";
import { useSession } from "../../../features/sessions/SessionProvider";
import type { WorkspaceTab } from "../../../shared/workspace/types";
import { WorkspacePage, type WorkspacePageProps } from "../../../shared/workspace/WorkspacePage";
import { BrowserTools } from "./BrowserTools";
import { DownloadImageTab } from "./DownloadImageTab";
import { FeatureDetailsIcon, FeatureDetailsTab } from "./FeatureDetailsTab";
import { ManageTracksTab } from "./ManageTracksTab";
import {
  TrackSetSettingsIcon,
  TrackSetSettingsTab,
  TrackSettingsIcon,
  TrackSettingsTab,
} from "./TrackSettingsTab";

/**
 * The browser's frame around `children`, the browser route's page. The browser layout
 * renders it, so its panels stay as they are while the URL moves between sessions. The left
 * panel shows either the browser's tools, named for the side bar's Browser entry: the open
 * session's card, then saved regions; every saved session, which the session menu's All
 * sessions also shows; or tracks to add from collections, which shows the collections of the
 * open session's assembly.
 */
export function BrowserPage({ children }: { children: ReactNode }) {
  const assembly =
    useSession(({ active }) => active?.stores.useBrowserStore.getState().assembly.id) ??
    supportedAssemblies[0].id;
  return (
    <CollectionsScope assembly={assembly}>
      <BrowserTabContainersProvider>
        <SessionWorkspacePage
          title="Browser"
          left={[
            { id: browserPanels.tools, title: "Genome Browser", children: <BrowserTools /> },
            {
              id: browserPanels.sessions,
              title: "Sessions",
              children: <SessionsPanel />,
            },
            {
              id: browserPanels.tracks,
              title: "Add tracks",
              children: <SessionTracksPanel />,
            },
          ]}
          right={[
            {
              id: browserTabs.assist,
              title: "AI Assist",
              icon: <AutoAwesome />,
              children: <AgentPanel />,
            },
          ]}
          tools={[
            {
              id: browserTabs.downloadImage,
              title: "Download image",
              icon: <Download />,
              children: <DownloadImageTab />,
            },
            {
              id: browserTabs.manageTracks,
              title: "Manage tracks",
              icon: <Layers />,
              children: <ManageTracksTab />,
            },
          ]}
        >
          {children}
        </SessionWorkspacePage>
      </BrowserTabContainersProvider>
      <CollectionsNotice />
    </CollectionsScope>
  );
}

/**
 * The page's frame, with right panel tabs that belong to the open session: switching sessions
 * swaps them for the tabs this browser saved for the session it opens, or for AI Assist alone
 * if it was open, and a reload restores them. Each track's
 * settings open in a tab of their own, named for the track, as do the details of the feature
 * last selected in it; both close once the track is removed. Reading the session here, not in `BrowserPage`, keeps the page's heading and panels
 * from rendering again when the session or its tracks change.
 */
function SessionWorkspacePage({
  right = [],
  tools,
  ...props
}: Omit<WorkspacePageProps, "rightScope" | "rightTab"> & {
  /** Tabs for tools that work on the open session, so the page offers them only while one is. */
  tools: readonly WorkspaceTab[];
}) {
  const sessionId = useSession((session) => session.active?.id);
  const tracks = useOpenSessionTrackState(selectTracks, NO_TRACKS);
  const trackSets = useOpenSessionTrackState(selectTrackSets, NO_TRACK_SETS);
  // A tab for an open id, a track's or a track set's settings or a track's selected feature
  // details, while that track or track set still exists.
  const itemTab = (id: string): WorkspaceTab | undefined => {
    const detailsTrackId = featureDetailsTabTrack(id);
    if (detailsTrackId !== undefined) {
      const track = tracks.find((candidate) => candidate.base.id === detailsTrackId);
      if (!track) return undefined;
      return {
        id,
        title: `${track.base.title} details`,
        icon: <FeatureDetailsIcon color={track.base.color} />,
        children: <FeatureDetailsTab trackId={track.base.id} />,
      };
    }
    const trackSetId = trackSetSettingsTabSet(id);
    if (trackSetId !== undefined) {
      const trackSet = trackSets.find((candidate) => candidate.id === trackSetId);
      if (!trackSet) return undefined;
      return {
        id,
        title: trackSet.title,
        icon: <TrackSetSettingsIcon />,
        children: <TrackSetSettingsTab trackSetId={trackSet.id} />,
      };
    }
    const trackId = trackSettingsTabTrack(id);
    const track = tracks.find((candidate) => candidate.base.id === trackId);
    if (!track) return undefined;
    return {
      id,
      title: track.base.title,
      icon: <TrackSettingsIcon color={track.base.color} />,
      children: <TrackSettingsTab trackId={track.base.id} />,
    };
  };
  return (
    <WorkspacePage
      {...props}
      right={sessionId === undefined ? right : [...right, ...tools]}
      rightTab={itemTab}
      rightScope={sessionId}
    />
  );
}

const NO_TRACKS: readonly AnyTrackInstance[] = [];
const NO_TRACK_SETS: TrackStore["trackSets"] = [];

/** Part of the open session's track state, following its changes, or `none` while none is open. */
function useOpenSessionTrackState<T>(select: (state: TrackStore) => T, none: T): T {
  const trackStore = useSession((session) => session.active?.stores.useTrackStore);
  const subscribe = useCallback(
    (onChange: () => void) => trackStore?.subscribe(onChange) ?? (() => {}),
    [trackStore],
  );
  return useSyncExternalStore(
    subscribe,
    () => (trackStore ? select(trackStore.getState()) : none),
    () => none,
  );
}

const selectTracks = (state: TrackStore) => state.tracks;
const selectTrackSets = (state: TrackStore) => state.trackSets;

/**
 * The Tracks panel for the open session's tracks. It reads the session itself, so switching
 * sessions re-renders the panel rather than the whole frame. It adds to the session and removes
 * from it, so it waits while an agent has control.
 */
function SessionTracksPanel() {
  const assembly = useSession(
    ({ active }) => active?.stores.useBrowserStore.getState().assembly.id,
  );
  const trackStore = useSession(({ active }) => active?.stores.useTrackStore);
  const signal = useSession(({ active }) => active?.signal);
  const { held, control } = useAgentControl();
  const session = useMemo(
    () =>
      trackStore && signal && assembly
        ? { trackStore, signal, assembly, locked: held, isLocked: control.held }
        : undefined,
    [trackStore, signal, assembly, held, control],
  );
  return (
    <AgentControlBoundary
      sx={{ display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 }}
    >
      <CollectionTracksPanel session={session} />
    </AgentControlBoundary>
  );
}
