import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { MoreActionsButton } from "./MoreActionsButton";

const meta = {
  title: "Primitives/MoreActionsButton",
  component: MoreActionsButton,
  args: {
    label: "Actions for session Alpha",
    popup: "menu",
    controls: undefined,
    onClick: fn(),
  },
} satisfies Meta<typeof MoreActionsButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const States: Story = {
  render: (args) => (
    <Stack direction="row" spacing={1}>
      <MoreActionsButton {...args} />
      <MoreActionsButton {...args} label="Open menu trigger" controls="demo-menu" />
      <MoreActionsButton {...args} label="Disabled actions" disabled />
    </Stack>
  ),
};
