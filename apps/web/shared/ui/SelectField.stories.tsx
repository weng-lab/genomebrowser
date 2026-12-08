import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SelectField } from "./SelectField";

const assemblyOptions = [
  { value: "hg38", label: "Human (GRCh38 / hg38)" },
  { value: "mm10", label: "Mouse (GRCm38 / mm10)" },
];

function ControlledSelect({ native = false, disabled = false, error = false }) {
  const [value, setValue] = useState(native ? "" : "hg38");
  return (
    <Box sx={{ maxWidth: 320 }}>
      <SelectField
        label={native ? "Track type" : "Assembly"}
        value={value}
        options={
          native
            ? [
                { value: "bigwig", label: "BigWig" },
                { value: "bigbed", label: "BigBed" },
                { value: "bam", label: "BAM" },
              ]
            : assemblyOptions
        }
        native={native}
        emptyOption={native ? "From the URL: BigWig" : undefined}
        disabled={disabled}
        error={error}
        helperText={error ? "Choose a supported assembly." : undefined}
        onChange={setValue}
      />
    </Box>
  );
}

const meta = {
  title: "Primitives/SelectField",
  component: ControlledSelect,
} satisfies Meta<typeof ControlledSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const States: Story = {
  render: () => (
    <Stack spacing={2}>
      <ControlledSelect />
      <ControlledSelect native />
      <ControlledSelect error />
      <ControlledSelect disabled />
    </Stack>
  ),
};
