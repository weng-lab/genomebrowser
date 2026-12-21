"use client";

import { useCallback, useMemo, useState } from "react";
import type { AssemblyDefinition, GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { ControlToolbar, type ControlToolbarProps } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import DownloadIcon from "@mui/icons-material/Download";
import SortIcon from "@mui/icons-material/Sort";
import { Button } from "../../../shared/ui/Button";
import { visuallyHidden } from "../../../shared/ui/theme";
import { useOpenTab, useShownTab } from "../../../shared/workspace/panels/rightTabs";
import { useBrowserSvgRef } from "../BrowserSvg";
import { browserTabs, trackSettingsTabTrack } from "../panels";
import { useBrowserTabContainers } from "../browserTabContainers";
import { screenSearchAssembly, screenSearchUrl } from "../screenSearch";
import { TrackSetSettingsPane } from "./TrackSetSettingsPane";
import { TrackSettingsPane } from "./TrackSettingsPane";

export type BrowserViewProps = {
  stores: GenomeBrowserStores;
  /**
   * When true, resets the toolbar search popup, which renders outside an `inert` subtree. The
   * parent is responsible for making the view `inert` while `locked` is true. Tool tabs lock in
   * the right panel instead.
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
  const assembly = useBrowserStore((state) => state.assembly);
  const search = useMemo(() => toolbarSearch(assembly), [assembly]);
  return (
    <>
      <Box key={locked ? "locked" : "free"} sx={{ mb: 2 }}>
        <ControlToolbar
          browserStore={useBrowserStore}
          search={search}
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
    </>
  );
}

/**
 * The toolbar's region search for `assembly`: coordinates, genes, SNPs, and cCREs where the lab's
 * search covers the assembly, and coordinates alone where it does not.
 */
function toolbarSearch(assembly: AssemblyDefinition): ControlToolbarProps["search"] {
  const searchAssembly = screenSearchAssembly(assembly);
  return searchAssembly
    ? {
        assembly: searchAssembly,
        graphqlUrl: screenSearchUrl,
        queries: ["Gene", "SNP", "cCRE", "Coordinate"],
      }
    : { assembly: "GRCh38", graphqlUrl: screenSearchUrl, queries: ["Coordinate"] };
}

/** Each track's settings tab shows the app's own pane around the browser's settings. */
function renderTrackSettingsPane(trackId: string) {
  return <TrackSettingsPane trackId={trackId} />;
}

/** Each track set's settings tab shows the app's own pane around the browser's settings. */
function renderTrackSetSettingsPane(trackSetId: string) {
  return <TrackSetSettingsPane trackSetId={trackSetId} />;
}
