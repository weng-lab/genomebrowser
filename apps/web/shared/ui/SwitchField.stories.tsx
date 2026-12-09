import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SwitchField } from "./SwitchField";

function ControlledSwitch() {
  const [enabled, setEnabled] = useState(true);
  return (
    <Stack>
      <SwitchField
        label="Allow agents to control my open session"
        checked={enabled}
        onChange={setEnabled}
      />
      <SwitchField label="Unavailable setting" checked={false} disabled onChange={() => {}} />
    </Stack>
  );
}

const meta = {
  title: "Primitives/SwitchField",
  component: ControlledSwitch,
} satisfies Meta<typeof ControlledSwitch>;

export default meta;

export const States: StoryObj<typeof meta> = {};
