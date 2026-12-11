"use client";

import { useState } from "react";
import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { ControlToolbar } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import DownloadIcon from "@mui/icons-material/Download";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import SortIcon from "@mui/icons-material/Sort";
import { Button } from "../../../shared/ui/Button";
import { useOpenTab } from "../../../shared/workspace/panels/rightTabs";
import { useBrowserSvgRef } from "../BrowserSvg";
import { browserTabs } from "../panels";
import { addTracksFromUrls } from "../urlTracks";
import { AddTracksDialog } from "./AddTracksDialog";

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
 * Pure genome browser presentation for one set of browser and track stores. Its tools open in
 * right panel tabs. Expects `BrowserSvgProvider` in its ancestor tree, inside a `WorkspacePage`.
 */
export function BrowserView({ stores, locked = false }: BrowserViewProps) {
  const { useBrowserStore, useTrackStore } = stores;
  const svgRef = useBrowserSvgRef();
  const openTab = useOpenTab();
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
      <GenomeBrowser browserStore={useBrowserStore} trackStore={useTrackStore} svgRef={svgRef} />
      <AddTracksDialog
        add={(requests, signal) => addTracksFromUrls(useTrackStore, requests, signal)}
        open={addOpen && !locked}
        onClose={() => setAddOpen(false)}
      />
    </>
  );
}
