import ContentCopy from "@mui/icons-material/ContentCopy";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { ActionMenu, MenuAction } from "./ActionMenu";

const meta = {
  title: "Overlays/ActionMenu",
  component: ActionMenu,
  args: {
    label: "Item actions",
    children: [
      <MenuAction
        key="copy"
        icon={<ContentCopy fontSize="small" />}
        label="Duplicate"
        onClick={fn()}
      />,
      <MenuAction
        key="delete"
        icon={<DeleteOutline fontSize="small" />}
        label="Delete"
        tone="danger"
        onClick={fn()}
      />,
    ],
  },
} satisfies Meta<typeof ActionMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithIcons: Story = {};

export const TextOnlyAndDisabled: Story = {
  render: () => (
    <Stack direction="row" spacing={1}>
      <ActionMenu label="Actions for collection Enhancers">
        <MenuAction label="Rename" onClick={fn()} />
        <MenuAction label="Delete collection" tone="danger" onClick={fn()} />
      </ActionMenu>
      <ActionMenu label="Disabled actions" disabled>
        <MenuAction label="Rename" onClick={fn()} />
      </ActionMenu>
    </Stack>
  ),
};
