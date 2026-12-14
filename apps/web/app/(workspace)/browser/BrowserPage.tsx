"use client";

import AutoAwesome from "@mui/icons-material/AutoAwesome";
import Download from "@mui/icons-material/Download";
import Sort from "@mui/icons-material/Sort";
import type { AnyTrackInstance, TrackStore } from "@weng-lab/genomebrowser";
import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { AgentPanel } from "../../../features/agent/components/AgentPanel";
import { supportedAssemblies } from "../../../features/browser/assemblies";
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
import { SaveStatus } from "../../../features/sessions/components/SaveStatus";
import { SessionsPanel } from "../../../features/sessions/components/SessionsPanel";
import { SessionSwitcher } from "../../../features/sessions/components/SessionSwitcher";
import { useSession } from "../../../features/sessions/SessionProvider";
import { usePanelState } from "../../../shared/workspace/panels/panelState";
import type { WorkspaceTab } from "../../../shared/workspace/types";
import { WorkspacePage, type WorkspacePageProps } from "../../../shared/workspace/WorkspacePage";
import { BrowserTools } from "./BrowserTools";
import { DownloadImageTab } from "./DownloadImageTab";
import { FeatureDetailsIcon, FeatureDetailsTab } from "./FeatureDetailsTab";
import { SortTracksTab } from "./SortTracksTab";
import {
  TrackSetSettingsIcon,
  TrackSetSettingsTab,
  TrackSettingsIcon,
  TrackSettingsTab,
} from "./TrackSettingsTab";

/**
 * The browser's frame around `children`, the browser route's page. The browser layout
 * renders it, so the session switcher and its menu stay open while the URL moves
 * between sessions, such as when the open session is deleted. The left panel shows either
 * the browser's tools, named for the side bar's Browser entry: the open session's card, then
 * saved regions; every saved session, which the session menu's All sessions also shows; or
 * tracks to add from collections, which shows the collections of the open session's assembly.
 * The menu's New session shows sessions with the New session form open.
 */
export function BrowserPage({ children }: { children: ReactNode }) {
  const showLeft = usePanelState((state) => state.showLeft);
  const [creating, setCreating] = useState(false);
  const showSessions = () => showLeft(browserPanels.sessions);
  const assembly =
    useSession(({ active }) => active?.stores.useBrowserStore.getState().assembly.id) ??
    supportedAssemblies[0].id;
  return (
    <CollectionsScope assembly={assembly}>
      <BrowserTabContainersProvider>
        <SessionWorkspacePage
          title="Browser"
          heading={
            <SessionSwitcher
              onAllSessions={showSessions}
              onNewSession={() => {
                showSessions();
                setCreating(true);
              }}
            />
          }
          actions={<SaveStatus />}
          left={[
            { id: browserPanels.tools, title: "Genome Browser", children: <BrowserTools /> },
            {
              id: browserPanels.sessions,
              title: "Sessions",
              children: <SessionsPanel creating={creating} onCreatingChange={setCreating} />,
            },
            {
              id: browserPanels.tracks,
              title: "Tracks",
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
              id: browserTabs.sortTracks,
              title: "Sort tracks",
              icon: <Sort />,
              children: <SortTracksTab />,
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
 * sessions re-renders the panel rather than the whole frame.
 */
function SessionTracksPanel() {
  const trackStore = useSession(({ active }) => active?.stores.useTrackStore);
  return <CollectionTracksPanel trackStore={trackStore} />;
}
