import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { createBrowserStore, createTrackStore, GenomeBrowser, hg38 } from "@weng-lab/genomebrowser";
import { bigWigModule } from "@weng-lab/genomebrowser-tracks/bigwig";
import { useState } from "react";
import { TrackSettingsPane } from "../features/browser/components/TrackSettingsPane";

const useBrowserStore = createBrowserStore({
  assembly: hg38,
  region: { chromosome: "chr12", start: 53_365_153, end: 53_405_654 },
  trackWidth: 600,
});

// A track with a long title, two color settings, and metadata, as in a real session.
const useTrackStore = createTrackStore({
  modules: [bigWigModule],
  tracks: [
    bigWigModule.create({
      base: { id: "signal", title: "Aggregate H3K27ac, all ENCODE biosamples", color: "#1f6fe5" },
      config: { url: "https://downloads.wenglab.org/H3K27ac_All_ENCODE_MAR20_2024_merged.bw" },
      metadata: { Assay: "ChIP-seq", Priority: 5 },
    }),
  ],
});

/**
 * A track's settings in a right panel tab of the given width, rendered by a real browser
 * beside it, as the browser page shows them.
 */
function TrackSettingsTabPreview({ width }: { width: number }) {
  const [tab, setTab] = useState<HTMLElement | null>(null);
  return (
    <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2, p: 2 }}>
      <Box
        sx={{
          width,
          flexShrink: 0,
          bgcolor: "background.paper",
          border: 1,
          borderColor: "divider",
        }}
      >
        {/* The tab's padding, as BrowserToolTab gives it. */}
        <Box ref={setTab} sx={{ p: 2 }} />
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <GenomeBrowser
          sizing="fixed"
          browserStore={useBrowserStore}
          trackStore={useTrackStore}
          trackSettings={{
            onOpen: () => {},
            containers: new Map(tab ? [["signal", tab]] : []),
            renderPane: (trackId) => <TrackSettingsPane trackId={trackId} />,
            shownTrackId: "signal",
          }}
        />
      </Box>
    </Box>
  );
}

const meta = {
  title: "App/TrackSettingsPane",
  component: TrackSettingsTabPreview,
  parameters: { layout: "fullscreen" },
  args: { width: 360 },
} satisfies Meta<typeof TrackSettingsTabPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The right panel at its narrowest, where rows stack and the + swatch wraps. */
export const Narrow: Story = { args: { width: 280 } };
