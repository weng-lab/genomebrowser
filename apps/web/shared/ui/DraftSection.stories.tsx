import Box from "@mui/material/Box";
import List from "@mui/material/List";
import ListItem from "@mui/material/ListItem";
import ListItemText from "@mui/material/ListItemText";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button } from "./Button";
import { DraftSection } from "./DraftSection";

const rows = [
  ["HepG2 H3K4me3", "HepG2, H3K4me3"],
  ["K562 DNase", "K562, DNase"],
  ["K562 H3K27ac", "K562, H3K27ac"],
  ["GENCODE 50 basic", "No values"],
];

const meta = {
  title: "Composition/DraftSection",
  component: DraftSection,
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 360 }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    title: "Sorted order, not applied",
    actions: (
      <>
        <Button variant="neutral" size="small" onClick={fn()}>
          Discard
        </Button>
        <Button variant="primary" size="small" onClick={fn()}>
          Apply order
        </Button>
      </>
    ),
    children: (
      <List disablePadding dense>
        {rows.map(([title, values]) => (
          <ListItem key={title}>
            <ListItemText
              primary={title}
              secondary={values}
              slotProps={{ secondary: { variant: "caption" } }}
            />
          </ListItem>
        ))}
      </List>
    ),
  },
} satisfies Meta<typeof DraftSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Manage tracks' sorted order, before Apply order. */
export const Default: Story = {};

/** Not a draft: the same content, shown plainly, which stays mounted as the draft comes and goes. */
export const Inactive: Story = { args: { active: false } };

/** In a narrow panel, the buttons wrap under the title. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <Box sx={{ maxWidth: 240 }}>
        <Story />
      </Box>
    ),
  ],
};
