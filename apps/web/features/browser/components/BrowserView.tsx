"use client";

import { useCallback, useState } from "react";
import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { createDbSnpTrackSet } from "@weng-lab/genomebrowser-tracks/dbsnp";
import { ControlToolbar } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import DownloadIcon from "@mui/icons-material/Download";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import SortIcon from "@mui/icons-material/Sort";
import { Button } from "../../../shared/ui/Button";
import { useOpenTab, useShownTab } from "../../../shared/workspace/panels/rightTabs";
import { useBrowserSvgRef } from "../BrowserSvg";
import { maxSessionTracks } from "../limits";
import { browserTabs, trackSettingsTabTrack } from "../panels";
import { useTrackSettingsContainers } from "../trackSettingsContainers";
import { addTracksFromUrls } from "../urlTracks";
import { AddTracksDialog } from "./AddTracksDialog";
import { TrackSetSettingsPane } from "./TrackSetSettingsPane";
import { TrackSettingsPane } from "./TrackSettingsPane";

export type BrowserViewProps = {
  stores: GenomeBrowserStores;
  /**
   * When true, closes `AddTracksDialog` and resets the toolbar search popup, which render
   * outside an `inert` subtree. The parent is responsible for making the view `inert` while
   * `locked` is true. Tool tabs lock in the right panel instead.
   */
  locked?: boolean;
};

/**
 * Pure genome browser presentation for one set of browser and track stores. Its tools and
 * each track's and track set's settings open in right panel tabs. Expects `BrowserSvgProvider` and
 * `TrackSettingsContainersProvider` in its ancestor tree, inside a `WorkspacePage`.
 */
export function BrowserView({ stores, locked = false }: BrowserViewProps) {
  const { useBrowserStore, useTrackStore } = stores;
  const supportsDbSnp = useBrowserStore((state) => state.assembly.id === "hg38");
  const svgRef = useBrowserSvgRef();
  const openTab = useOpenTab();
  // A track's gear opens its settings in a right panel tab, which the browser renders into.
  const openTrackSettings = useCallback(
    (trackId: string) => openTab(browserTabs.trackSettings(trackId)),
    [openTab],
  );
  // A track set's bracket opens its settings in a right panel tab of its own too.
  const openTrackSetSettings = useCallback(
    (trackSetId: string) => openTab(browserTabs.trackSetSettings(trackSetId)),
    [openTab],
  );
  const trackSettingsContainers = useTrackSettingsContainers();
  // The browser shades the track whose settings tab the right panel shows.
  const shownTab = useShownTab();
  const shownTrackId = shownTab === undefined ? undefined : trackSettingsTabTrack(shownTab);
  const [addOpen, setAddOpen] = useState(false);
  // The Add tracks dialog and the search list render outside an inert browser, so locking
  // closes the dialog and resets the search.
  const [lockedBefore, setLockedBefore] = useState(locked);
  if (locked !== lockedBefore) {
    setLockedBefore(locked);
    if (locked) setAddOpen(false);
  }

  function addDbSnp() {
    const { tracks, trackSets } = createDbSnpTrackSet();
    const state = useTrackStore.getState();
    if (
      state.trackSets.some(({ id }) => id === trackSets[0].id) ||
      tracks.some(({ base }) => state.getTrack(base.id))
    ) {
      return "This session already contains dbSNP 155 tracks.";
    }
    if (state.tracks.length + tracks.length > maxSessionTracks) {
      return `A session holds at most ${maxSessionTracks} tracks. Leave room for both dbSNP tracks.`;
    }
    const result = state.applyTrackChanges({ add: tracks, addTrackSets: trackSets });
    return result.ok ? undefined : result.error;
  }

  return (
    <>
      <Box key={locked ? "locked" : "free"} sx={{ mb: 2 }}>
        <ControlToolbar
          browserStore={useBrowserStore}
          search={{
            assembly: "GRCh38",
            graphqlUrl: "/api/screen-graphql",
            queries: ["Coordinate"],
          }}
          managementActions={
            <>
              <Button
                size="small"
                startIcon={<SortIcon />}
                onClick={() => openTab(browserTabs.sortTracks)}
              >
                Sort tracks
              </Button>
              <Button
                size="small"
                startIcon={<DownloadIcon />}
                onClick={() => openTab(browserTabs.downloadImage)}
              >
                Download
              </Button>
              {/* A temporary placement (#368), until the collections design settles. */}
              <Button size="small" startIcon={<PlaylistAddIcon />} onClick={() => setAddOpen(true)}>
                Add tracks
              </Button>
            </>
          }
        />
      </Box>
      <GenomeBrowser
        browserStore={useBrowserStore}
        trackStore={useTrackStore}
        svgRef={svgRef}
        trackSettings={{
          onOpen: openTrackSettings,
          containers: trackSettingsContainers.track,
          renderPane: renderTrackSettingsPane,
          shownTrackId,
        }}
        trackSetSettings={{
          onOpen: openTrackSetSettings,
          containers: trackSettingsContainers.trackSet,
          renderPane: renderTrackSetSettingsPane,
        }}
      />
      <AddTracksDialog
        add={(requests, signal) => addTracksFromUrls(useTrackStore, requests, signal)}
        addDbSnp={supportsDbSnp ? addDbSnp : undefined}
        open={addOpen && !locked}
        onClose={() => setAddOpen(false)}
      />
    </>
  );
}

/** Each track's settings tab shows the app's own pane around the browser's settings. */
function renderTrackSettingsPane(trackId: string) {
  return <TrackSettingsPane trackId={trackId} />;
}

/** Each track set's settings tab shows the app's own pane around the browser's settings. */
function renderTrackSetSettingsPane(trackSetId: string) {
  return <TrackSetSettingsPane trackSetId={trackSetId} />;
}
