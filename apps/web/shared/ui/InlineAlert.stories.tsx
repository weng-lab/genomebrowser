import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { InlineAlert } from "./InlineAlert";

const meta = {
  title: "Feedback/InlineAlert",
  component: InlineAlert,
  args: {
    severity: "error",
    children: "Couldn’t load your collections. Check your connection and try again.",
    actionLabel: "Try again",
    onAction: fn(),
  },
} satisfies Meta<typeof InlineAlert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ErrorWithRetry: Story = {};

export const Severities: Story = {
  render: (args) => (
    <Stack spacing={1.5} sx={{ maxWidth: 520 }}>
      <InlineAlert severity="error" actionLabel="Retry" onAction={args.onAction}>
        Agent preferences are unavailable.
      </InlineAlert>
      <InlineAlert severity="warning">
        This session has unsaved changes from another tab.
      </InlineAlert>
      <InlineAlert severity="info">
        Only files with a hosted URL can be saved into a collection.
      </InlineAlert>
      <InlineAlert severity="success">All tracks passed file validation.</InlineAlert>
    </Stack>
  ),
};
