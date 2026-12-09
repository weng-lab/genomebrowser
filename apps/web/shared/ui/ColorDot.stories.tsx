import Stack from "@mui/material/Stack";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { swatchColors } from "./color";
import { ColorDot } from "./ColorDot";

const meta = {
  title: "Composition/ColorDot",
  component: ColorDot,
  args: {
    color: swatchColors[1].color,
    size: 12,
  },
} satisfies Meta<typeof ColorDot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllStates: Story = {
  render: () => (
    <Stack direction="row" spacing={2} alignItems="center">
      <ColorDot color={swatchColors[1].color} size={12} />
      <ColorDot color={swatchColors[2].color} size={12} outlined />
      <ColorDot color={swatchColors[4].color} size={12} faded />
      <ColorDot color={null} size={12} />
    </Stack>
  ),
};
