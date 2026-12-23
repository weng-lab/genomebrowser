import Box from "@mui/material/Box";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { swatchColors } from "./color";
import { NameAndColor } from "./NameAndColor";
import { tokens } from "./tokens";

function NameAndColorExample({ withColor = true }: { withColor?: boolean }) {
  const [color, setColor] = useState<string | null>(swatchColors[1].color);
  return (
    <Box
      sx={{
        width: 300,
        border: 1,
        borderColor: "divider",
        borderRadius: tokens.radius.overlay,
        bgcolor: "background.paper",
      }}
    >
      <NameAndColor
        nameLabel="Region name"
        initialName="HS2 enhancer"
        onRename={fn()}
        onDone={fn()}
        color={
          withColor
            ? {
                label: "Region color",
                colors: swatchColors,
                value: color,
                onChange: setColor,
                allowNone: true,
                noneLabel: "Hidden",
              }
            : undefined
        }
      />
    </Box>
  );
}

const meta = {
  title: "Composition/NameAndColor",
  component: NameAndColorExample,
} satisfies Meta<typeof NameAndColorExample>;

export default meta;

export const Default: StoryObj<typeof meta> = {};

/** A name alone, for something without a color, such as a track set. */
export const NameOnly: StoryObj<typeof meta> = { args: { withColor: false } };
