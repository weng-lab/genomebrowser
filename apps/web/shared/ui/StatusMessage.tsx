import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

export type StatusMessageProps = {
  /** Why there is nothing to show, or what is loading. */
  message: ReactNode;
  /** `error` when content could not be loaded. Defaults to `neutral`. */
  tone?: "neutral" | "error";
  /** An optional recovery button below the message, such as "Try again". */
  action?: ReactNode;
  sx?: SxProps<Theme>;
};

/**
 * A quiet line of status where content would be (while loading, signed out, or before a
 * session is open), announced politely via `<output>`. For an empty list placeholder card,
 * use `EmptyState`; for an attention-grabbing error banner, use `InlineAlert`.
 */
export function StatusMessage({ message, tone = "neutral", action, sx }: StatusMessageProps) {
  return (
    <Box
      component="output"
      sx={[
        { display: "flex", flexDirection: "column", gap: 1 },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Typography variant="body2" color={tone === "error" ? "error" : "text.secondary"}>
        {message}
      </Typography>
      {action && <Box>{action}</Box>}
    </Box>
  );
}
