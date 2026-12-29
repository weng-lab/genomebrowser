"use client";

import InboxOutlined from "@mui/icons-material/InboxOutlined";
import Layers from "@mui/icons-material/Layers";
import LayersOutlined from "@mui/icons-material/LayersOutlined";
import StarOutline from "@mui/icons-material/StarOutline";
import Box from "@mui/material/Box";
import type { BuiltIn } from "../schema";

const builtInIcons = { customTracks: InboxOutlined, defaultTracks: StarOutline };

/**
 * A collection's icon, the same wherever collections are listed: an inbox for My custom tracks, a
 * star for Default tracks, else layers, outlined when empty. `size` is in pixels; without it, the
 * icon is MUI's small size, which follows the root font size.
 */
export function CollectionIcon({
  builtIn,
  count,
  size,
}: {
  builtIn: BuiltIn | null;
  count: number;
  size?: number;
}) {
  const Icon = builtIn ? builtInIcons[builtIn] : count > 0 ? Layers : LayersOutlined;
  return (
    <Box sx={{ display: "flex", color: "primary.dark" }}>
      {size === undefined ? <Icon fontSize="small" /> : <Icon sx={{ fontSize: size }} />}
    </Box>
  );
}
