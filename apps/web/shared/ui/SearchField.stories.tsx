import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SearchField } from "./SearchField";

function ControlledSearch({ initial = "", placeholder = "Search sessions", disabled = false }) {
  const [value, setValue] = useState(initial);
  return (
    <Box sx={{ maxWidth: 300 }}>
      <SearchField
        placeholder={placeholder}
        value={value}
        onChange={setValue}
        disabled={disabled}
      />
    </Box>
  );
}

const meta = {
  title: "Primitives/SearchField",
  component: ControlledSearch,
} satisfies Meta<typeof ControlledSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const States: Story = {
  render: () => (
    <Stack spacing={2}>
      <ControlledSearch placeholder="Search tracks" />
      <ControlledSearch placeholder="Search collections" initial="H3K27ac" />
      <ControlledSearch placeholder="Search disabled" disabled />
    </Stack>
  ),
};
