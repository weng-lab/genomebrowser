import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { swatchColors } from "./color";
import { ColorPicker } from "./ColorPicker";
import { tokens } from "./tokens";

const meta = {
  title: "Composition/ColorPicker",
  component: ColorPicker,
  decorators: [
    (Story) => (
      <Box
        sx={{
          display: "inline-block",
          bgcolor: "background.paper",
          borderRadius: tokens.radius.overlay,
          boxShadow: 4,
        }}
      >
        <Story />
      </Box>
    ),
  ],
  args: {
    initialColor: swatchColors[1].color,
    label: "Example color",
    onApply: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof ColorPicker>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
