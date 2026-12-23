import CreateNewFolderOutlined from "@mui/icons-material/CreateNewFolderOutlined";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SelectField } from "./SelectField";

const assemblyOptions = [
  { value: "hg38", label: "Human (GRCh38 / hg38)" },
  { value: "mm10", label: "Mouse (GRCm38 / mm10)" },
];

const typeOptions = [
  { value: "bigwig", label: "Signal", group: "BigWig" },
  { value: "dynseq", label: "Base scores (dynseq)", group: "BigWig" },
  { value: "bigbed", label: "Regions", group: "BigBed" },
  { value: "bam", label: "Alignments", group: "BAM" },
];

function ControlledSelect({ grouped = false, disabled = false, error = false }) {
  const [value, setValue] = useState(grouped ? "" : "hg38");
  return (
    <Box sx={{ maxWidth: 320 }}>
      <SelectField
        label={grouped ? "Track type" : "Assembly"}
        value={value}
        options={grouped ? typeOptions : assemblyOptions}
        emptyOption={grouped ? "From the URL: Signal" : undefined}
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
      <ControlledSelect grouped />
      <ControlledSelect error />
      <ControlledSelect disabled />
    </Stack>
  ),
};

/** An option set apart below a line, with an icon in the menu, such as one that creates something. */
export const WithCreateOption: Story = {
  render: function WithCreateOption() {
    const [value, setValue] = useState("lab");
    return (
      <Box sx={{ maxWidth: 320 }}>
        <SelectField
          label="Collection"
          value={value}
          options={[
            { value: "lab", label: "Lab QC set" },
            { value: "liver", label: "Liver enhancer review" },
            {
              value: "new",
              label: "New collection…",
              icon: <CreateNewFolderOutlined fontSize="small" />,
              divider: true,
            },
          ]}
          onChange={setValue}
        />
      </Box>
    );
  },
};
