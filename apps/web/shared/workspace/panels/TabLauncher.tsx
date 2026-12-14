"use client";

import Box from "@mui/material/Box";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import MenuList from "@mui/material/MenuList";
import Typography from "@mui/material/Typography";
import { useId } from "react";
import type { WorkspaceTab } from "../types";

/**
 * The launcher tab's content: every tab the page can show, so the user can open one in the
 * launcher's place, or show it if it is already open. The arrow keys move between them, as in
 * a menu.
 */
export function TabLauncher({
  tabs,
  onOpen,
}: {
  tabs: readonly WorkspaceTab[];
  onOpen: (id: string) => void;
}) {
  const headingId = useId();
  return (
    <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "auto" }}>
      {/* Auto margins center the list, and still let it scroll from its top when it is taller. */}
      <Box sx={{ m: "auto", width: "100%", maxWidth: 320, p: 2 }}>
        <Typography
          id={headingId}
          component="h2"
          variant="subtitle1"
          sx={{ textAlign: "center", fontWeight: 500, mb: 1 }}
        >
          Open a tab
        </Typography>
        <MenuList aria-labelledby={headingId}>
          {tabs.map((tab) => (
            <MenuItem key={tab.id} onClick={() => onOpen(tab.id)}>
              <ListItemIcon>{tab.icon}</ListItemIcon>
              <ListItemText primary={tab.title} />
            </MenuItem>
          ))}
        </MenuList>
      </Box>
    </Box>
  );
}
