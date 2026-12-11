"use client";

import { useState } from "react";
import type { GenomeBrowserStores } from "@weng-lab/genomebrowser";
import { GenomeBrowser } from "@weng-lab/genomebrowser";
import { createDbSnpTrackSet } from "@weng-lab/genomebrowser-tracks/dbsnp";
import { ControlToolbar, DownloadImageDialog, TrackSortDialog } from "@weng-lab/genomebrowser-ui";
import Box from "@mui/material/Box";
import DownloadIcon from "@mui/icons-material/Download";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import SortIcon from "@mui/icons-material/Sort";
import { Button } from "../../../shared/ui/Button";
import { useBrowserSvgRef } from "../BrowserSvg";
import { maxSessionTracks } from "../limits";
import { getTrackSortOptions } from "../trackSort";
import { addTracksFromUrls } from "../urlTracks";
import { AddTracksDialog } from "./AddTracksDialog";

export type BrowserViewProps = {
  stores: GenomeBrowserStores;
  /**
   * When true, closes portals that mutate tracks (`AddTracksDialog`, `TrackSortDialog`) and
   * resets the toolbar search popup outside an `inert` subtree. The parent is responsible for
   * making the view `inert` while `locked` is true.
   */
  locked?: boolean;
};

/**
 * Pure genome browser presentation for one set of browser and track stores.
 * Expects `BrowserSvgProvider` in its ancestor tree.
 */
export function BrowserView({ stores, locked = false }: BrowserViewProps) {
  const { useBrowserStore, useTrackStore } = stores;
  const supportsDbSnp = useBrowserStore((state) => state.assembly.id === "hg38");
  const svgRef = useBrowserSvgRef();
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  // Dialogs and the search list render outside an inert browser, so locking
  // closes the ones that change tracks and resets the search.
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
        add={(requests, signal) => addTracksFromUrls(useTrackStore, requests, signal)}
        addDbSnp={supportsDbSnp ? addDbSnp : undefined}
        open={addOpen && !locked}
        onClose={() => setAddOpen(false)}
      />
      <TrackSortDialog
        trackStore={useTrackStore}
        open={sortOpen && !locked}
        onClose={() => setSortOpen(false)}
        options={sortOptions}
      />
    </>
  );
}
