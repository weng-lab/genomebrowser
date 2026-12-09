import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { DeleteAllButton } from "./DeleteAllButton";

const meta = {
  title: "Primitives/DeleteAllButton",
  component: DeleteAllButton,
  decorators: [
    (Story) => (
      <Box sx={{ width: 280 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    label: "Delete all regions",
    confirmTitle: "Delete all regions?",
    confirmText:
      "Every saved region, its highlight, and every group will be removed from this session.",
    confirmLabel: "Delete all",
    onDelete: fn(),
  },
} satisfies Meta<typeof DeleteAllButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithAlternativeAndDisabled: Story = {
  render: (args) => (
    <Stack spacing={1.5}>
      <DeleteAllButton
        {...args}
        label="Delete all sessions"
        confirmTitle="Delete all sessions?"
        confirmText="Every saved session will be deleted, including the one open in the browser."
        confirmAlternative={{ label: "Delete all but current", onConfirm: fn() }}
      />
      <DeleteAllButton {...args} disabled />
    </Stack>
  ),
};
