import Visibility from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import { alpha } from "@mui/material/styles";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import {
  CollapsibleSection,
  SectionCount,
  SectionPill,
  type CollapsibleSectionProps,
} from "./CollapsibleSection";
import { IconButton } from "./IconButton";
import { rowListSx } from "./rowList";

const rows = ["H3K27ac", "H3K4me3", "DNase-seq"];

/** Toggles itself, so the story collapses and expands as in the app. */
function Demo(props: CollapsibleSectionProps) {
  const [expanded, setExpanded] = useState(props.expanded);
  return (
    <List disablePadding sx={rowListSx}>
      <CollapsibleSection
        {...props}
        expanded={expanded}
        onToggle={() => {
          props.onToggle();
          setExpanded(!expanded);
        }}
      />
    </List>
  );
}

const meta = {
  title: "Composition/CollapsibleSection",
  component: CollapsibleSection,
  render: (args) => <Demo {...args} />,
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 320 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    label: "ENCODE marks",
    expanded: true,
    onToggle: fn(),
    title: (
      <>
        <SectionPill name="ENCODE marks" />
        <SectionCount value={rows.length} />
      </>
    ),
    actions: (
      <IconButton size="small" label="Hide ENCODE marks" tone="primary">
        <Visibility fontSize="small" />
      </IconButton>
    ),
    tint: "rgba(0, 0, 0, 0.04)",
    outline: "rgba(0, 0, 0, 0.12)",
    children: rows.map((row) => (
      <ListItem key={row} sx={{ px: 1.5, py: 0.75, typography: "body2" }}>
        {row}
      </ListItem>
    )),
  },
} satisfies Meta<typeof CollapsibleSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A gray section, as a track set or a region group without a color shows. */
export const Default: Story = {};

/** A region group in its color: the header tinted, an outline around it and its rows. */
export const Colored: Story = {
  args: {
    title: (
      <>
        <SectionPill name="Enhancers" color="#2e7d32" />
        <SectionCount value={rows.length} />
      </>
    ),
    tint: alpha("#2e7d32", 0.14),
    outline: alpha("#2e7d32", 0.5),
  },
};

export const Collapsed: Story = { args: { expanded: false } };
