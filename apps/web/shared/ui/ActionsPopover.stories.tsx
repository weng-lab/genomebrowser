import Divider from "@mui/material/Divider";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";
import { ActionsPopover } from "./ActionsPopover";
import { swatchColors } from "./color";
import { NameAndColor } from "./NameAndColor";

function PopoverExample() {
  const [name, setName] = useState("HS2 enhancer");
  const [color, setColor] = useState<string | null>(swatchColors[1].color);
  return (
    <ActionsPopover label={`Actions for region ${name}`}>
      {(close) => (
        <>
          <NameAndColor
            nameLabel="Region name"
            initialName={name}
            onRename={setName}
            onDone={close}
            color={{
              label: "Region color",
              colors: swatchColors,
              value: color,
              onChange: setColor,
              allowNone: true,
              noneLabel: "Hidden",
            }}
          />
          <Divider />
          <MenuList dense aria-label={`Actions for region ${name}`}>
            <MenuItem
              onClick={() => {
                close();
                fn()();
              }}
              sx={{ color: "error.main" }}
            >
              <ListItemText primary="Delete" />
            </MenuItem>
          </MenuList>
        </>
      )}
    </ActionsPopover>
  );
}

const meta = {
  title: "Overlays/ActionsPopover",
  component: PopoverExample,
} satisfies Meta<typeof PopoverExample>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
