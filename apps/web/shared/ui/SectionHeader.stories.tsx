import Add from "@mui/icons-material/Add";
import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { SectionHeader } from "./SectionHeader";

const meta = {
  title: "Composition/SectionHeader",
  component: SectionHeader,
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 320 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    title: "Regions",
    count: 6,
    actions: [
      { label: "Add region", icon: <Add />, onClick: fn() },
      { label: "Add group", icon: <CreateNewFolder />, onClick: fn() },
    ],
  },
} satisfies Meta<typeof SectionHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ExpandedAction: Story = {
  args: {
    actions: [
      { label: "Add region", icon: <Add />, expanded: true, controls: "demo-form", onClick: fn() },
      { label: "Add group", icon: <CreateNewFolder />, onClick: fn() },
    ],
  },
};
