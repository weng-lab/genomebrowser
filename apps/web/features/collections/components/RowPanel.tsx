"use client";

import Box from "@mui/material/Box";
import type { ReactNode } from "react";

/**
 * The look of a table row's panel: what comes first across its width, then the track's settings
 * beside its metadata, or above it where there's no room for both.
 */
export function RowPanel({
  children,
  settings,
  metadata,
}: {
  children?: ReactNode;
  /** Left out while there are none to show, as before a new track's files are checked. */
  settings: ReactNode;
  metadata: ReactNode;
}) {
  return (
    <Box
      sx={{
        container: "row-panel / inline-size",
        bgcolor: "action.hover",
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Box sx={{ px: 2, py: 1.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
        {children}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            columnGap: 4,
            rowGap: 1.5,
            alignItems: "start",
            ...(settings && {
              "@container row-panel (min-width: 900px)": {
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              },
            }),
          }}
        >
          {settings && <Box sx={{ minWidth: 0 }}>{settings}</Box>}
          <Box sx={{ minWidth: 0 }}>{metadata}</Box>
        </Box>
      </Box>
    </Box>
  );
}
