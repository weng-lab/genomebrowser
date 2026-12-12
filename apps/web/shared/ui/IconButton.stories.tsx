import Close from "@mui/icons-material/Close";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import FilterList from "@mui/icons-material/FilterList";
import Visibility from "@mui/icons-material/Visibility";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { IconButton } from "./IconButton";
import { tokens } from "./tokens";

const meta = {
  title: "Primitives/IconButton",
  component: IconButton,
  args: {
    label: "Filter rows",
    children: <FilterList />,
    onClick: fn(),
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TonesAndStates: Story = {
  render: (args) => (
    <Stack direction="row" spacing={2} alignItems="center">
      <IconButton label="Filter" tooltip onClick={args.onClick}>
        <FilterList />
      </IconButton>
      <IconButton label="Hide highlights" tone="primary" size="small" onClick={args.onClick}>
        <Visibility fontSize="small" />
      </IconButton>
      <IconButton label="Remove track" tone="danger" tooltip onClick={args.onClick}>
        <DeleteOutline />
      </IconButton>
      <IconButton label="Disabled filter" disabled onClick={args.onClick}>
        <FilterList />
      </IconButton>
      <Box sx={{ bgcolor: "primary.main", p: 0.75, borderRadius: tokens.radius.control }}>
        <IconButton label="Close panel" tone="onPrimary" size="small" onClick={args.onClick}>
          <Close fontSize="small" />
        </IconButton>
      </Box>
    </Stack>
  ),
};
