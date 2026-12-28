import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusTag } from "./StatusTag";
import { titleBarSurfaceSx } from "./theme";

const meta = {
  title: "Feedback/StatusTag",
  component: StatusTag,
  args: {
    label: "All changes saved",
    tone: "success",
  },
} satisfies Meta<typeof StatusTag>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Saved: Story = {};

export const AllStates: Story = {
  render: () => (
    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
      <StatusTag label="All changes saved" tone="success" />
      <StatusTag label="Saving…" busy />
      <StatusTag label="Retrying…" tone="warning" busy />
      <StatusTag label="Not saved" tone="error" />
      <StatusTag label="Unsaved" />
    </Stack>
  ),
};

/** On the top bar's navy, as the session's save status shows. */
export const OnPrimary: Story = {
  render: () => (
    <Box sx={{ ...titleBarSurfaceSx, p: 2 }}>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <StatusTag label="All changes saved" tone="success" onPrimary />
        <StatusTag label="Saving…" busy onPrimary />
        <StatusTag label="Retrying…" tone="warning" busy onPrimary />
        <StatusTag label="Not saved" tone="error" onPrimary />
        <StatusTag label="Unsaved" onPrimary />
      </Stack>
    </Box>
  ),
};
