import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { swatchColors } from "./color";
import { SwatchPicker } from "./SwatchPicker";
import type { SwatchPickerProps } from "./SwatchPicker";

function ControlledSwatchPicker({
  initial,
  ...rest
}: Omit<SwatchPickerProps, "value" | "onChange"> & { initial: string | null }) {
  const [color, setColor] = useState(initial);
  return (
    <Box sx={{ width: 250 }}>
      <SwatchPicker {...rest} value={color} onChange={setColor} />
    </Box>
  );
}

const meta = {
  title: "Composition/SwatchPicker",
  component: ControlledSwatchPicker,
  args: { label: "Group color", colors: swatchColors, initial: swatchColors[1].color },
} satisfies Meta<typeof ControlledSwatchPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Colors: Story = {};

export const NoneAndCustom: Story = { args: { allowNone: true, allowCustom: true } };

export const Hidden: Story = {
  args: {
    label: "Region color",
    allowNone: true,
    noneLabel: "Hidden",
    allowCustom: true,
    initial: null,
  },
};

export const CustomChosen: Story = { args: { allowCustom: true, initial: "#e91e63" } };

/** A form's color row, as in a track's settings: packed at the left with even gaps. */
export const InForm: Story = {
  args: {
    label: "Clamp indicator color",
    customLabel: "Custom clamp indicator color",
    allowCustom: true,
    align: "start",
  },
};

export const Disabled: Story = { args: { allowCustom: true, align: "start", disabled: true } };
