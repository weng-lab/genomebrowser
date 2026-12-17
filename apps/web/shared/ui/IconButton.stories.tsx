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

// One spy for every button in the stories, so the Actions panel logs their clicks.
const onClick = fn();

const meta = {
  title: "Primitives/IconButton",
  component: IconButton,
  args: {
    label: "Filter rows",
    children: <FilterList />,
    onClick,
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const TonesAndStates: Story = {
  render: () => (
    <Stack direction="row" spacing={2} alignItems="center">
      <IconButton label="Filter" tooltip onClick={onClick}>
        <FilterList />
      </IconButton>
      <IconButton label="Hide highlights" tone="primary" size="small" onClick={onClick}>
        <Visibility fontSize="small" />
      </IconButton>
      <IconButton label="Remove track" tone="danger" tooltip onClick={onClick}>
        <DeleteOutline />
      </IconButton>
      <IconButton label="Disabled filter" disabled onClick={onClick}>
        <FilterList />
      </IconButton>
      <Box sx={{ bgcolor: "primary.main", p: 0.75, borderRadius: tokens.radius.control }}>
        <IconButton label="Close panel" tone="onPrimary" size="small" onClick={onClick}>
          <Close fontSize="small" />
        </IconButton>
      </Box>
    </Stack>
  ),
};
