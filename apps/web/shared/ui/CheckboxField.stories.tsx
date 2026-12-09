import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { CheckboxField } from "./CheckboxField";

function ControlledCheckbox() {
  const [a, setA] = useState(true);
  const [b, setB] = useState(false);
  return (
    <Stack>
      <CheckboxField label="GENCODE 50 basic" checked={a} onChange={setA} />
      <CheckboxField label="Human cCREs" checked={b} onChange={setB} />
      <CheckboxField
        label="Apply color to all regions (disabled)"
        checked={false}
        disabled
        onChange={() => {}}
      />
    </Stack>
  );
}

const meta = {
  title: "Primitives/CheckboxField",
  component: ControlledCheckbox,
} satisfies Meta<typeof ControlledCheckbox>;

export default meta;

export const States: StoryObj<typeof meta> = {};
