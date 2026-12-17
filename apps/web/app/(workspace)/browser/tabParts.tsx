"use client";

import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import {
  useBrowserTabContainer,
  type ContainerKind,
} from "../../../features/browser/browserTabContainers";

/**
 * The element a right panel tab shows the browser's `kind` content for `id` in, such as a
 * track's settings or its selected feature's details, which the browser renders into it.
 */
export function TabContainer({ kind, id }: { kind: ContainerKind; id: string }) {
  const container = useBrowserTabContainer(kind, id);
  return <Box ref={container} />;
}

/** A light disc behind a tab's icon, which keeps any color visible on the navy tab strip. */
export function TabIconDisc({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 22,
        height: 22,
        borderRadius: "50%",
        bgcolor: "background.paper",
        color,
      }}
    >
      {children}
    </Box>
  );
}
