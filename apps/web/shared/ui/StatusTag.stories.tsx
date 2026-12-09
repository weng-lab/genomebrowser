import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusTag } from "./StatusTag";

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
