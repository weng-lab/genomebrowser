import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { gnomad, k562 } from "./track-sets-mockup/data";
import { SetPanelCards } from "./track-sets-mockup/SetPanelCards";
import { SetSaveDialog } from "./track-sets-mockup/SetSaveDialog";
import { SetTable } from "./track-sets-mockup/SetTable";

/**
 * MOCKUP, not the app: how collections could store and show track sets. The tables work on made-up
 * tracks and a made-up session, and nothing is saved.
 */
const meta = {
  title: "Mockups/Track sets in collections",
  component: SetTable,
  parameters: { layout: "fullscreen", controls: { disable: true } },
  args: { collection: k562, editable: true, inSession: ["h3k27ac"] },
  render: (args) => (
    <Box sx={{ height: "100vh" }}>
      <SetTable {...args} />
    </Box>
  ),
} satisfies Meta<typeof SetTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The default: sets are rows of the collection, in its order, each beside its bracket. */
export const OwnCollection: Story = { name: "1. Your collection" };

/** Grouped by a field, which replaces the sets. A tag still names each track's set. */
export const GroupedByField: Story = {
  name: "2. Grouped by a field",
  args: { groupBy: "Assay" },
};

/** A Library collection that is one set, which can only be added from. */
export const LibraryCollection: Story = {
  name: "3. Library collection that is one set",
  args: { collection: gnomad, editable: false, inSession: [] },
};

/** The Tracks panel beside the browser. A collection that is one set needs no row for it. */
export const TracksPanel: Story = {
  name: "4. Tracks panel cards",
  render: () => <SetPanelCards />,
};

/** Saving a session's tracks, which takes its sets along. */
export const SaveSessionTracks: Story = {
  name: "5. Save session tracks",
  render: () => <SetSaveDialog />,
};
