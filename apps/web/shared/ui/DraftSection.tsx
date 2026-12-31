"use client";

import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { useId, type ReactNode } from "react";
import { tokens } from "./tokens";

export type DraftSectionProps = {
  /**
   * Whether the content is a draft. While it isn't, the children show plainly, with no box,
   * title, or buttons, and stay mounted as it turns on and off, keeping their focus and state.
   */
  active?: boolean;
  /** Says what the content is and that it is not applied, such as "Sorted order, not applied". */
  title: string;
  /** Buttons at the header's end that apply or discard the draft. */
  actions: ReactNode;
  children: ReactNode;
};

/**
 * Content shown before it is applied, such as the track order a sort would give: a blue-tinted
 * box with a dashed outline, headed by a title that says it is not applied and the buttons that
 * apply or discard it. The outline and the title, not the tint alone, mark it as a draft. The
 * header wraps its buttons under the title in a narrow panel.
 */
export function DraftSection({ active = true, title, actions, children }: DraftSectionProps) {
  const titleId = useId();
  return (
    <Box
      component="section"
      aria-labelledby={active ? titleId : undefined}
      sx={
        active
          ? {
              display: "flex",
              flexDirection: "column",
              gap: 0.75,
              p: 0.75,
              border: 1,
              borderStyle: "dashed",
              borderColor: "secondary.main",
              borderRadius: tokens.radius.button,
              bgcolor: "background.subtle",
            }
          : undefined
      }
    >
      {active && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 0.5,
            minHeight: 32,
            pl: 0.75,
          }}
        >
          <Typography
            id={titleId}
            component="h3"
            variant="body2"
            sx={{ flexGrow: 1, fontWeight: "fontWeightMedium", color: "primary.main" }}
          >
            {title}
          </Typography>
          <Box sx={{ display: "flex", gap: 0.5 }}>{actions}</Box>
        </Box>
      )}
      {children}
    </Box>
  );
}
