import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { SectionLabel } from "./SectionLabel";

const meta = {
  title: "Composition/SectionLabel",
  component: SectionLabel,
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 280 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    children: "Recent sessions",
  },
} satisfies Meta<typeof SectionLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const HeadingElement: Story = {
  args: { component: "h4", children: "Today" },
};
