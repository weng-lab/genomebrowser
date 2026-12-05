"use client";

import { useState } from "react";
import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { ControlToolbar, DownloadImageDialog, TrackSortDialog } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import DownloadIcon from "@mui/icons-material/Download";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import SortIcon from "@mui/icons-material/Sort";
import { useBrowserSvgRef } from "../BrowserSvg";
import { getTrackSortOptions } from "../trackSort";
import { AddTracksDialog } from "./AddTracksDialog";

export type BrowserViewProps = {
  stores: GenomeBrowserStores;
  /** When true, closes interactive dialogs that mutate tracks and resets the toolbar search. */
  locked?: boolean;
};

/** Pure genome browser presentation for one set of browser and track stores. */
export function BrowserView({ stores, locked = false }: BrowserViewProps) {
  const { useBrowserStore, useTrackStore } = stores;
  const svgRef = useBrowserSvgRef();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // Dialogs and the search list render outside an inert browser, so locking
  // closes the ones that change the session and resets the search.
  const [lockedBefore, setLockedBefore] = useState(locked);
  if (locked !== lockedBefore) {
    setLockedBefore(locked);
    if (locked) {
      setSortOpen(false);
      setAddOpen(false);
    }
  }
  // Read the tracks when Sort is clicked rather than subscribing, so track changes
  // do not re-render the controls. A sort is a one-time operation.
  const [sortOptions, setSortOptions] = useState(() =>
    getTrackSortOptions(useTrackStore.getState()),
  );
  const openSort = () => {
    setSortOptions(getTrackSortOptions(useTrackStore.getState()));
    setSortOpen(true);
  };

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
              <Button size="small" startIcon={<SortIcon />} onClick={openSort}>
                Sort tracks
              </Button>
              <Button
                size="small"
                startIcon={<DownloadIcon />}
                onClick={() => setDownloadOpen(true)}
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
      <DownloadImageDialog
        browserStore={useBrowserStore}
        svgRef={svgRef}
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
      />
      <AddTracksDialog
        trackStore={useTrackStore}
        open={addOpen}
        onClose={() => setAddOpen(false)}
      />
      <TrackSortDialog
        trackStore={useTrackStore}
        open={sortOpen}
        onClose={() => setSortOpen(false)}
        options={sortOptions}
      />
    </>
  );
}
