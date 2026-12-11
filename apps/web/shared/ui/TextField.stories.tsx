import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { TextField } from "./TextField";
import type { TextFieldProps } from "./TextField";

function ControlledTextField(props: TextFieldProps) {
  const [value, setValue] = useState("");
  return <TextField {...props} value={value} onChange={(event) => setValue(event.target.value)} />;
}

const meta = {
  title: "Primitives/TextField",
  component: ControlledTextField,
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 360 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    label: "Collection name",
    placeholder: "ENCODE enhancers",
  },
} satisfies Meta<typeof ControlledTextField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const States: Story = {
  render: () => (
    <Stack spacing={2}>
      <TextField
        label="Region name"
        placeholder="HS2"
        defaultValue=""
        slotProps={{ inputLabel: { shrink: true } }}
        helperText="Optional display name for the saved region."
      />
      <TextField
        label="Coordinates"
        defaultValue="chr12:bad"
        error
        helperText="Enter coordinates like chr12:53,365,153-53,405,654."
      />
      <TextField label="Read-only value" defaultValue="hg38" disabled />
      <TextField
        label="Preferences"
        multiline
        minRows={3}
        defaultValue="Prefer hg38 and color H3K27ac tracks orange."
        helperText="47/1000"
      />
    </Stack>
  ),
};
