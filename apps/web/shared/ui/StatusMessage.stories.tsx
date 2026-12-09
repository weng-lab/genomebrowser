import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { StatusMessage } from "./StatusMessage";

const meta = {
  title: "Feedback/StatusMessage",
  component: StatusMessage,
  args: {
    message: "Loading saved sessions…",
    tone: "neutral",
  },
} satisfies Meta<typeof StatusMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = {};

export const AllStates: Story = {
  render: () => (
    <Stack spacing={2}>
      <StatusMessage message="Sign in to open and save sessions." />
      <StatusMessage message="Could not reach saved sessions. Retrying…" tone="error" />
      <StatusMessage
        message="Opening session failed."
        tone="error"
        action={
          <Button size="small" onClick={fn()}>
            Try again
          </Button>
        }
      />
    </Stack>
  ),
};
