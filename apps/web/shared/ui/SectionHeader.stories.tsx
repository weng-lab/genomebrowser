import Add from "@mui/icons-material/Add";
import CreateNewFolder from "@mui/icons-material/CreateNewFolder";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import PushPinOutlined from "@mui/icons-material/PushPinOutlined";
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

/** A track settings tab's header: a long title that shortens, and a red destructive action. */
export const LongTitleAndDestructive: Story = {
  args: {
    title: "Aggregate H3K27ac, all ENCODE biosamples",
    count: undefined,
    component: "h2",
    actions: [
      { id: "pin", label: "Pin track", icon: <PushPinOutlined />, onClick: fn() },
      { label: "Remove track", icon: <DeleteOutline />, destructive: true, onClick: fn() },
    ],
  },
};

/** Actions blocked for a moment, such as while the browser loads: grayed, still focusable. */
export const DisabledActions: Story = {
  args: {
    ...LongTitleAndDestructive.args,
    actions: [
      { id: "pin", label: "Pin track", icon: <PushPinOutlined />, disabled: true, onClick: fn() },
      {
        label: "Remove track",
        icon: <DeleteOutline />,
        destructive: true,
        disabled: true,
        onClick: fn(),
      },
    ],
  },
};
