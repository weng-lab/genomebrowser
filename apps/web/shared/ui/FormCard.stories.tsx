import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { FormCard, FormCardActions } from "./FormCard";
import { SelectField } from "./SelectField";
import { TextField } from "./TextField";

function FormCardExample({ align = "start" }: { align?: "start" | "end" }) {
  const [name, setName] = useState("");
  const [assembly, setAssembly] = useState("hg38");
  return (
    <Box sx={{ maxWidth: 320 }}>
      <FormCard label="New session" onSubmit={fn()} onCancel={fn()}>
        <TextField
          label="Session name"
          placeholder="New session"
          value={name}
          onChange={(event) => setName(event.target.value)}
          slotProps={{ inputLabel: { shrink: true } }}
        />
        <SelectField
          label="Assembly"
          value={assembly}
          options={[
            { value: "hg38", label: "Human (GRCh38 / hg38)" },
            { value: "mm10", label: "Mouse (GRCm38 / mm10)" },
          ]}
          onChange={setAssembly}
        />
        <FormCardActions submitLabel="Create" onCancel={fn()} align={align} />
      </FormCard>
    </Box>
  );
}

const meta = {
  title: "Composition/FormCard",
  component: FormCardExample,
} satisfies Meta<typeof FormCardExample>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StartAligned: Story = { args: { align: "start" } };

export const EndAligned: Story = { args: { align: "end" } };
