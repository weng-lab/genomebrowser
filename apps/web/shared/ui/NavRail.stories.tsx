import BookmarkBorder from "@mui/icons-material/BookmarkBorder";
import CollectionsBookmarkOutlined from "@mui/icons-material/CollectionsBookmarkOutlined";
import FolderOutlined from "@mui/icons-material/FolderOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import ViewStreamOutlined from "@mui/icons-material/ViewStreamOutlined";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { NavRail } from "./NavRail";

const meta = {
  title: "Composition/NavRail",
  component: NavRail,
  decorators: [
    (Story) => (
      <Box sx={{ display: "flex", height: 420, border: 1, borderColor: "divider" }}>
        <Story />
      </Box>
    ),
  ],
  args: {
    "aria-label": "Workspace navigation",
    brand: (
      <Typography variant="subtitle2" sx={{ fontWeight: 700, letterSpacing: "0.04em" }}>
        GB
      </Typography>
    ),
    sections: [
      [
        { label: "Browser", icon: <ViewStreamOutlined />, href: "#browser", current: "page" },
        { label: "Collections", icon: <CollectionsBookmarkOutlined />, href: "#collections" },
      ],
      [
        {
          label: "Sessions",
          icon: <FolderOutlined />,
          expanded: true,
          controls: "left-panel",
          onClick: fn(),
        },
        { label: "Regions", icon: <BookmarkBorder />, expanded: false, onClick: fn() },
      ],
    ],
    bottom: [{ label: "Settings", icon: <SettingsOutlined />, href: "#settings" }],
  },
} satisfies Meta<typeof NavRail>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
