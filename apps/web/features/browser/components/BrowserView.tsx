"use client";

import { useCallback, useMemo, useState } from "react";
import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { ControlToolbar } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import DownloadIcon from "@mui/icons-material/Download";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import LayersIcon from "@mui/icons-material/Layers";
import { Button } from "../../../shared/ui/Button";
import { visuallyHidden } from "../../../shared/ui/theme";
import { useOpenTab, useShownTab } from "../../../shared/workspace/panels/rightTabs";
import { useBrowserSvgRef } from "../BrowserSvg";
import { browserTabs, trackSettingsTabTrack } from "../panels";
import { useBrowserTabContainers } from "../browserTabContainers";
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
 * Pure genome browser presentation for one set of browser and track stores. Its tools, each
 * track's and track set's settings, and a selected feature's details open in right panel tabs.
 * Expects `BrowserSvgProvider` and `BrowserTabContainersProvider` in its ancestor tree, inside a
 * `WorkspacePage`.
 */
export function BrowserView({ stores, locked = false }: BrowserViewProps) {
  const { useBrowserStore, useTrackStore } = stores;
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
  // Selecting a feature, such as a ClinVar variant, shows its details in its track's tab. Focus
  // stays on the feature, so the user can step on to the next one, and the change is announced.
  const [detailsShown, setDetailsShown] = useState("");
  const openFeatureDetails = useCallback(
    (trackId: string) => {
      openTab(browserTabs.featureDetails(trackId), { focus: false });
      const title = useTrackStore.getState().getTrack(trackId)?.base.title ?? "Feature";
      // A trailing space that alternates changes the text each time, so selecting another
      // feature in the same track is announced again.
      setDetailsShown((last) => {
        const message = `${title} details show in the right panel.`;
        return last === message ? `${message}\u00a0` : message;
      });
    },
    [openTab, useTrackStore],
  );
  const tabContainers = useBrowserTabContainers();
  // One object while the callback and containers stay, so the browser skips re-rendering them.
  const featureDetails = useMemo(
    () => ({ onOpen: openFeatureDetails, containers: tabContainers.featureDetails }),
    [openFeatureDetails, tabContainers.featureDetails],
  );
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
                startIcon={<LayersIcon />}
                onClick={() => openTab(browserTabs.manageTracks)}
              >
                Manage tracks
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
          containers: tabContainers.track,
          renderPane: renderTrackSettingsPane,
          shownTrackId,
        }}
        trackSetSettings={{
          onOpen: openTrackSetSettings,
          containers: tabContainers.trackSet,
          renderPane: renderTrackSetSettingsPane,
        }}
        featureDetails={featureDetails}
      />
      <Box role="status" sx={visuallyHidden}>
        {detailsShown}
      </Box>
      <AddTracksDialog
        add={(requests, signal) => addTracksFromUrls(useTrackStore, requests, signal)}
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
