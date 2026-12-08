import Box from "@mui/material/Box";
import type { ReactNode } from "react";

export type TrackSettingsFieldGridProps = {
  children: ReactNode;
};

/** A responsive flow for fields that may form as many usable columns as fit. */
export function TrackSettingsFieldGrid({ children }: TrackSettingsFieldGridProps) {
  return (
    <Box
      sx={{
        alignItems: "start",
        display: "grid",
        gap: 1.25,
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))",
        minWidth: 0,
      }}
    >
      {children}
    </Box>
  );
}

/** A responsive row whose related fields stay together and stack in source order. */
export type TrackSettingsFieldRowProps = {
  children: ReactNode;
};

export function TrackSettingsFieldRow({ children }: TrackSettingsFieldRowProps) {
  // Stack on the row's own width, not the viewport's, so narrow hosts such as side panels stack too.
  return (
    <Box sx={{ containerType: "inline-size", minWidth: 0 }}>
      <Box
        sx={{
          alignItems: "start",
          display: "flex",
          flexWrap: "nowrap",
          gap: 1.25,
          minWidth: 0,
          "& > *": {
            flex: "1 1 0",
            minWidth: 0,
          },
          [`@container (max-width: ${FIELD_ROW_STACK_WIDTH})`]: {
            flexDirection: "column",
            "& > *": {
              flex: "0 0 auto",
              width: "100%",
            },
          },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

/** Below this row width, related fields stack; two dimension fields with buttons need about this. */
const FIELD_ROW_STACK_WIDTH = "30rem";

export type TrackSettingsFullRowProps = {
  children: ReactNode;
};

/** An item that deliberately spans every column of a settings field grid. */
export function TrackSettingsFullRow({ children }: TrackSettingsFullRowProps) {
  return <Box sx={{ display: "grid", gridColumn: "1 / -1", minWidth: 0 }}>{children}</Box>;
}
